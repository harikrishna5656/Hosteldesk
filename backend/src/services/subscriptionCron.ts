import { supabase } from '../db/supabase.js';
import nodemailer from 'nodemailer';

let cronTimer: NodeJS.Timeout | null = null;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

async function sendExpiryReminderEmail(to: string, name: string, planName: string, daysLeft: number): Promise<void> {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASS;
  if (!user || !pass || pass.includes('xxxx')) return;

  const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  await transporter.sendMail({
    from: `"HostelDesk Billing" <${user}>`,
    to,
    subject: `Your HostelDesk ${planName} subscription expires in ${daysLeft} day(s)`,
    html: `<p>Hi <strong>${name}</strong>,</p><p>Your <strong>${planName}</strong> plan/trial ends in <strong>${daysLeft} day(s)</strong>. Renew in the Billing section to keep all limits and features active without interruption.</p>`,
  });
}

export async function runSubscriptionLifecycleSweep(): Promise<{
  downgradedTrials: number;
  downgradedPastDue: number;
  remindersSent: number;
}> {
  let downgradedTrials = 0;
  let downgradedPastDue = 0;
  let remindersSent = 0;

  try {
    const { data: freePlan } = await supabase.from('plans').select('id').eq('code', 'free').maybeSingle();
    if (!freePlan) return { downgradedTrials, downgradedPastDue, remindersSent };

    const now = new Date();
    const nowIso = now.toISOString();
    const farFuture = new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000).toISOString();

    // 1. Downgrade expired trials -> Free
    const { data: expTrials } = await supabase
      .from('subscriptions')
      .update({
        plan_id: freePlan.id,
        status: 'active',
        billing_cycle: 'monthly',
        trial_ends_at: null,
        cancel_at_period_end: false,
        extra_properties: 0,
        current_period_start: nowIso,
        current_period_end: farFuture,
        updated_at: nowIso,
      })
      .eq('status', 'trialing')
      .lte('trial_ends_at', nowIso)
      .select('id');
    downgradedTrials = expTrials?.length || 0;

    // 2. Downgrade past_due subscriptions whose 7-day grace window elapsed -> Free
    const graceCutoff = new Date(now.getTime() - 7 * ONE_DAY_MS).toISOString();
    const { data: expGrace } = await supabase
      .from('subscriptions')
      .update({
        plan_id: freePlan.id,
        status: 'active',
        billing_cycle: 'monthly',
        cancel_at_period_end: false,
        extra_properties: 0,
        current_period_start: nowIso,
        current_period_end: farFuture,
        updated_at: nowIso,
      })
      .eq('status', 'past_due')
      .lte('current_period_end', graceCutoff)
      .select('id');
    downgradedPastDue = expGrace?.length || 0;

    // 3. Expiry reminders at T-7, T-3, T-1 days
    const { data: activeSubs } = await supabase
      .from('subscriptions')
      .select('id, owner_id, status, trial_ends_at, current_period_end, plan:plans(code, name)')
      .in('status', ['trialing', 'active']);

    for (const sub of activeSubs || []) {
      const planCode = (sub as any).plan?.code;
      const planName = (sub as any).plan?.name || 'Starter';
      if (planCode === 'free') continue;

      const targetIso = sub.status === 'trialing' && sub.trial_ends_at ? sub.trial_ends_at : sub.current_period_end;
      const daysLeft = Math.ceil((new Date(targetIso).getTime() - now.getTime()) / ONE_DAY_MS);
      if (daysLeft === 7 || daysLeft === 3 || daysLeft === 1) {
        const { data: owner } = await supabase
          .from('users')
          .select('email, full_name')
          .eq('id', sub.owner_id)
          .maybeSingle();
        if (owner?.email) {
          await sendExpiryReminderEmail(owner.email, owner.full_name || 'Owner', planName, daysLeft).catch(() => null);
          remindersSent += 1;
        }
      }
    }
  } catch (err: any) {
    console.warn('[SubscriptionCron] Sweep error:', err?.message || err);
  }

  return { downgradedTrials, downgradedPastDue, remindersSent };
}

export function startSubscriptionLifecycleCron(): void {
  if (cronTimer) return;
  cronTimer = setInterval(() => {
    void runSubscriptionLifecycleSweep();
  }, ONE_DAY_MS);
  cronTimer.unref();
}
