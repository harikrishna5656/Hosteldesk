import { supabase } from '../db/supabase.js';
import { sendCheckinWelcome, sendRentReminder, CheckinWelcomePayload } from './email.js';
import type { AutoRentReminderPayload } from './rentReminderCron.js';
import { getDailyEmailQuotaStatus, incrementDailyEmailCount } from './dailyEmailQuota.js';

let retryTimer: NodeJS.Timeout | null = null;

export async function enqueueEmailRetry(params: {
  hostelId: string;
  tenantId: string;
  type?: string;
  recipientEmail: string;
  payload: CheckinWelcomePayload | AutoRentReminderPayload;
  errorMessage: string;
}): Promise<void> {
  try {
    const nextRetryAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();
    await supabase.from('email_retry_queue').insert({
      hostel_id: params.hostelId,
      tenant_id: params.tenantId,
      type: params.type || 'checkin_welcome',
      recipient_email: params.recipientEmail,
      payload: params.payload,
      attempts: 1,
      last_error: params.errorMessage,
      next_retry_at: nextRetryAt,
      status: 'pending',
    });
  } catch (err: any) {
    console.warn('[EmailQueue] Failed to enqueue retry:', err?.message || err);
  }
}

export async function processPendingEmailRetries(options?: {
  tenantIds?: string[];
  sendCheckinFn?: typeof sendCheckinWelcome;
  sendRentReminderFn?: typeof sendRentReminder;
}): Promise<number> {
  const nowIso = new Date().toISOString();
  let query = supabase
    .from('email_retry_queue')
    .select('*')
    .eq('status', 'pending')
    .lte('next_retry_at', nowIso)
    .order('created_at', { ascending: true })
    .limit(20);

  if (options?.tenantIds && options.tenantIds.length > 0) {
    query = query.in('tenant_id', options.tenantIds);
  }

  const { data: rows, error } = await query;

  if (error || !rows || rows.length === 0) {
    return 0;
  }

  const checkinSender = options?.sendCheckinFn || sendCheckinWelcome;
  const rentSender = options?.sendRentReminderFn || sendRentReminder;
  let processedCount = 0;

  for (const row of rows) {
    try {
      const quota = await getDailyEmailQuotaStatus();
      if (!quota.allowed) {
        break;
      }
      if (row.type === 'auto_rent_reminder') {
        const p = row.payload as AutoRentReminderPayload;
        await rentSender(
          row.recipient_email,
          p.tenantName,
          Number(p.amount),
          p.dueDate,
          p.roomNumber,
          p.hostelName,
          p.cycleLabel,
          { floor: p.floor ?? null, ownerWhatsapp: p.ownerWhatsapp ?? null }
        );
        if (row.tenant_id) {
          const { data: tRow } = await supabase
            .from('tenants')
            .select('reminders_sent')
            .eq('id', row.tenant_id)
            .maybeSingle();
          if (tRow) {
            await supabase
              .from('tenants')
              .update({ reminders_sent: Number(tRow.reminders_sent || 0) + 1 })
              .eq('id', row.tenant_id);
          }
        }
      } else {
        await checkinSender(row.payload as CheckinWelcomePayload);
      }

      await supabase
        .from('email_retry_queue')
        .update({ status: 'sent', last_error: null })
        .eq('id', row.id);
      incrementDailyEmailCount();
      processedCount += 1;
    } catch (err: any) {
      const nextAttempts = (row.attempts || 0) + 1;
      const exhausted = nextAttempts >= 5;
      const backoffMs = Math.pow(2, nextAttempts) * 60 * 1000;
      await supabase
        .from('email_retry_queue')
        .update({
          attempts: nextAttempts,
          last_error: err?.message || 'Retry failed',
          next_retry_at: new Date(Date.now() + backoffMs).toISOString(),
          status: exhausted ? 'failed' : 'pending',
        })
        .eq('id', row.id);
    }
  }
  return processedCount;
}

export function startEmailRetryWorker(): void {
  if (retryTimer) return;
  retryTimer = setInterval(() => {
    void processPendingEmailRetries();
  }, 2 * 60 * 1000);
  retryTimer.unref();
}
