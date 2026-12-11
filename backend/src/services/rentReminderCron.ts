import { supabase } from '../db/supabase.js';
import { sendRentReminder } from './email.js';
import { getDailyEmailQuotaStatus, incrementDailyEmailCount } from './dailyEmailQuota.js';

let rentReminderTimer: NodeJS.Timeout | null = null;
let rentReminderBootTimer: NodeJS.Timeout | null = null;
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export interface RentDueEvaluation {
  isDue: boolean;
  cycleKey: string;
  cycleLabel: string;
  dueDateLabel: string;
  dueDateIso: string;
}

export interface AutoRentReminderPayload {
  cycleKey: string;
  tenantName: string;
  amount: number;
  dueDate: string;
  roomNumber: string;
  floor?: number | null;
  hostelName: string;
  ownerWhatsapp?: string | null;
  cycleLabel: string;
}

function parseDateOnlyUtc(input: string | Date): Date {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    const [y, m, d] = input.slice(0, 10).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const dt = new Date(input);
  return new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
}

export function toDateOnlyIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addOneMonthUtc(date: Date): Date {
  const result = new Date(date.getTime());
  const targetMonth = result.getUTCMonth() + 1;
  result.setUTCMonth(targetMonth);
  if (result.getUTCMonth() > targetMonth % 12) {
    result.setUTCDate(0);
  }
  return result;
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function formatFullDate(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Mirrors frontend `getTenantCycleInfo()` so automated monthly emails align
 * exactly with the UI due-cycle rollover:
 *  - Paid tenant whose 1-month cycle has ended (`cycleEnd <= today`) enters the next monthly cycle.
 *  - Unpaid active tenant at least 1 day past `rentDue` (or past `cycleEnd`) gets reminded for current cycle.
 */
export function evaluateTenantRentDue(
  tenant: {
    status: string;
    paid: boolean;
    check_in: string;
    rent_due?: string | null;
    cycle_start_date?: string | null;
    cycle_end_date?: string | null;
    rent_amount: number | string;
  },
  referenceDate: Date = new Date()
): RentDueEvaluation | null {
  if (tenant.status !== 'active' || Number(tenant.rent_amount) <= 0) {
    return null;
  }

  const today = parseDateOnlyUtc(referenceDate);
  const checkIn = parseDateOnlyUtc(tenant.cycle_start_date || tenant.check_in);
  const cycleEnd = tenant.cycle_end_date
    ? parseDateOnlyUtc(tenant.cycle_end_date)
    : addOneMonthUtc(checkIn);

  if (tenant.paid) {
    if (today.getTime() < cycleEnd.getTime()) {
      return null;
    }
    const nextEnd = addOneMonthUtc(cycleEnd);
    const startIso = toDateOnlyIso(cycleEnd);
    const endIso = toDateOnlyIso(nextEnd);
    return {
      isDue: true,
      cycleKey: `${startIso}_${endIso}`,
      cycleLabel: `${formatShortDate(cycleEnd)} – ${formatShortDate(nextEnd)}`,
      dueDateLabel: formatFullDate(cycleEnd),
      dueDateIso: startIso,
    };
  }

  const rentDue = tenant.rent_due ? parseDateOnlyUtc(tenant.rent_due) : checkIn;
  const daysSinceDue = Math.floor((today.getTime() - rentDue.getTime()) / (24 * 60 * 60 * 1000));
  if (daysSinceDue < 1 && today.getTime() < cycleEnd.getTime()) {
    return null;
  }

  const startIso = toDateOnlyIso(checkIn);
  const endIso = toDateOnlyIso(cycleEnd);
  return {
    isDue: true,
    cycleKey: `${startIso}_${endIso}`,
    cycleLabel: `${formatShortDate(checkIn)} – ${formatShortDate(cycleEnd)}`,
    dueDateLabel: formatFullDate(rentDue),
    dueDateIso: toDateOnlyIso(rentDue),
  };
}

export interface RentReminderSweepResult {
  checked: number;
  sentCount: number;
  queuedRetryCount: number;
  skippedDailyLimit: number;
  skippedDuplicate: number;
}

export async function runRentReminderSweep(options?: {
  referenceDate?: Date;
  hostelIds?: string[];
  dailyLimit?: number;
  sendFn?: typeof sendRentReminder;
}): Promise<RentReminderSweepResult> {
  const result: RentReminderSweepResult = {
    checked: 0,
    sentCount: 0,
    queuedRetryCount: 0,
    skippedDailyLimit: 0,
    skippedDuplicate: 0,
  };

  try {
    let query = supabase
      .from('tenants')
      .select(
        'id, hostel_id, room_id, room_number, name, email, status, paid, check_in, rent_due, cycle_start_date, cycle_end_date, rent_amount, reminders_sent'
      )
      .eq('status', 'active');

    if (options?.hostelIds && options.hostelIds.length > 0) {
      query = query.in('hostel_id', options.hostelIds);
    }

    const { data: tenants, error } = await query;
    if (error || !tenants || tenants.length === 0) {
      return result;
    }

    const hostelIdSet = Array.from(new Set(tenants.map((t: any) => t.hostel_id).filter(Boolean)));
    const { data: hostels } = await supabase
      .from('hostels')
      .select('id, owner_id, name, contact_phone')
      .in('id', hostelIdSet);

    const hostelMap = new Map<
      string,
      { id: string; owner_id: string; name: string; contact_phone?: string | null }
    >();
    const ownerIds = new Set<string>();
    for (const h of hostels || []) {
      hostelMap.set(h.id, h);
      if (h.owner_id) ownerIds.add(h.owner_id);
    }

    const ownerPhoneMap = new Map<string, string>();
    if (ownerIds.size > 0) {
      const { data: owners } = await supabase
        .from('users')
        .select('id, phone')
        .in('id', Array.from(ownerIds));
      for (const o of owners || []) {
        if (o.phone) ownerPhoneMap.set(o.id, String(o.phone).trim());
      }
    }

    const roomIds = Array.from(new Set(tenants.map((t: any) => t.room_id).filter(Boolean)));
    const roomFloorMap = new Map<string, number>();
    if (roomIds.length > 0) {
      const { data: rooms } = await supabase
        .from('rooms')
        .select('id, floor')
        .in('id', roomIds);
      for (const r of rooms || []) {
        if (r.floor !== null && r.floor !== undefined) {
          roomFloorMap.set(r.id, Number(r.floor));
        }
      }
    }

    const refDate = options?.referenceDate || new Date();
    const sender = options?.sendFn || sendRentReminder;
    let loggedDailyLimitWarning = false;

    for (const tenant of tenants as any[]) {
      const email = String(tenant.email || '').trim();
      if (!email || !email.includes('@')) continue;

      const evaluation = evaluateTenantRentDue(tenant, refDate);
      if (!evaluation?.isDue) continue;

      result.checked += 1;

      const hostel = hostelMap.get(tenant.hostel_id);
      if (!hostel) continue;

      // Deduplicate by (tenant_id, cycleKey) across restarts & daily sweeps
      const { data: alreadyLogged } = await supabase
        .from('email_retry_queue')
        .select('id')
        .eq('tenant_id', tenant.id)
        .eq('type', 'auto_rent_reminder')
        .in('status', ['sent', 'pending'])
        .contains('payload', { cycleKey: evaluation.cycleKey })
        .limit(1);

      if (alreadyLogged && alreadyLogged.length > 0) {
        result.skippedDuplicate += 1;
        continue;
      }

      const quota = await getDailyEmailQuotaStatus(options?.dailyLimit);
      if (!quota.allowed) {
        result.skippedDailyLimit += 1;
        if (!loggedDailyLimitWarning) {
          console.warn(
            `[RentReminderCron] Daily limit of ${quota.limit} free emails reached (${quota.used} sent today). Remaining reminders deferred until tomorrow.`
          );
          loggedDailyLimitWarning = true;
        }
        continue;
      }

      const ownerWhatsapp =
        String(hostel.contact_phone || '').trim() ||
        ownerPhoneMap.get(hostel.owner_id) ||
        null;
      const floor = tenant.room_id && roomFloorMap.has(tenant.room_id)
        ? roomFloorMap.get(tenant.room_id)!
        : null;

      const payload: AutoRentReminderPayload = {
        cycleKey: evaluation.cycleKey,
        tenantName: tenant.name,
        amount: Number(tenant.rent_amount),
        dueDate: evaluation.dueDateLabel,
        roomNumber: tenant.room_number,
        floor,
        hostelName: hostel.name || 'HostelDesk PG',
        ownerWhatsapp,
        cycleLabel: evaluation.cycleLabel,
      };

      try {
        await sender(
          email,
          payload.tenantName,
          payload.amount,
          payload.dueDate,
          payload.roomNumber,
          payload.hostelName,
          payload.cycleLabel,
          { floor: payload.floor, ownerWhatsapp: payload.ownerWhatsapp }
        );

        await supabase.from('email_retry_queue').insert({
          hostel_id: tenant.hostel_id,
          tenant_id: tenant.id,
          type: 'auto_rent_reminder',
          recipient_email: email,
          payload,
          attempts: 1,
          last_error: null,
          next_retry_at: new Date().toISOString(),
          status: 'sent',
        });

        await supabase
          .from('tenants')
          .update({ reminders_sent: Number(tenant.reminders_sent || 0) + 1 })
          .eq('id', tenant.id);

        incrementDailyEmailCount();
        result.sentCount += 1;
      } catch (sendErr: any) {
        await supabase.from('email_retry_queue').insert({
          hostel_id: tenant.hostel_id,
          tenant_id: tenant.id,
          type: 'auto_rent_reminder',
          recipient_email: email,
          payload,
          attempts: 1,
          last_error: sendErr?.message || 'Failed to send automatic rent reminder',
          next_retry_at: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
          status: 'pending',
        });
        result.queuedRetryCount += 1;
      }
    }
  } catch (err: any) {
    console.warn('[RentReminderCron] Sweep error:', err?.message || err);
  }

  return result;
}

export function startRentReminderCron(): void {
  if (!rentReminderBootTimer) {
    rentReminderBootTimer = setTimeout(() => {
      void runRentReminderSweep();
    }, 15_000);
    rentReminderBootTimer.unref();
  }
  if (!rentReminderTimer) {
    rentReminderTimer = setInterval(() => {
      void runRentReminderSweep();
    }, SIX_HOURS_MS);
    rentReminderTimer.unref();
  }
}
