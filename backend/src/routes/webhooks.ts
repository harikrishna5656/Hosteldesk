import { Router, Request, Response } from 'express';
import { supabase } from '../db/supabase.js';
import {
  addPeriodMonths,
  verifyRazorpayWebhookSignature,
} from '../services/subscriptionService.js';

const router = Router();

// Mounted with express.raw({ type: 'application/json' }) before express.json()
router.post('/razorpay', async (req: Request, res: Response): Promise<void> => {
  try {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
    const signature = String(req.headers['x-razorpay-signature'] || '');

    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      res.status(400).json({ error: 'Invalid webhook signature', code: 'INVALID_WEBHOOK_SIGNATURE' });
      return;
    }

    const event = JSON.parse(rawBody.toString('utf8'));
    const gatewayEventId = String(
      req.headers['x-razorpay-event-id'] ||
        event?.event_id ||
        `${event?.event}:${event?.payload?.payment?.entity?.id || event?.payload?.subscription?.entity?.id || event?.created_at}`
    );

    // Idempotent check via subscription_events unique gateway_event_id
    const { data: existingEvent } = await supabase
      .from('subscription_events')
      .select('id, processed')
      .eq('gateway_event_id', gatewayEventId)
      .maybeSingle();

    if (existingEvent) {
      res.status(200).json({ received: true, idempotent: true });
      return;
    }

    const { error: insertEventErr } = await supabase.from('subscription_events').insert({
      gateway_event_id: gatewayEventId,
      type: event?.event || 'unknown',
      payload: event,
      processed: false,
    });

    if (insertEventErr?.code === '23505') {
      res.status(200).json({ received: true, idempotent: true });
      return;
    }

    const eventType = String(event?.event || '');
    const paymentEntity = event?.payload?.payment?.entity;
    const subEntity = event?.payload?.subscription?.entity;

    if (eventType === 'payment.captured' && paymentEntity?.order_id) {
      const { data: inv } = await supabase
        .from('subscription_invoices')
        .select('*')
        .eq('gateway_order_id', paymentEntity.order_id)
        .maybeSingle();

      if (inv && inv.status !== 'paid') {
        const now = new Date();
        await supabase
          .from('subscription_invoices')
          .update({
            status: 'paid',
            gateway_payment_id: paymentEntity.id,
            paid_at: now.toISOString(),
          })
          .eq('id', inv.id);

        if (inv.subscription_id) {
          const planCode = paymentEntity?.notes?.planCode;
          const cycle: 'monthly' | 'annual' = paymentEntity?.notes?.cycle === 'annual' ? 'annual' : 'monthly';
          let planId: string | undefined;
          if (planCode) {
            const { data: pRow } = await supabase.from('plans').select('id').eq('code', planCode).maybeSingle();
            planId = pRow?.id;
          }
          const updates: Record<string, any> = {
            status: 'active',
            trial_ends_at: null,
            cancel_at_period_end: false,
            current_period_start: now.toISOString(),
            current_period_end: addPeriodMonths(now, cycle).toISOString(),
            updated_at: now.toISOString(),
          };
          if (planId) updates.plan_id = planId;
          await supabase.from('subscriptions').update(updates).eq('id', inv.subscription_id);
        }
      }
    } else if (eventType === 'payment.failed' && paymentEntity?.order_id) {
      const { data: inv } = await supabase
        .from('subscription_invoices')
        .select('id, subscription_id')
        .eq('gateway_order_id', paymentEntity.order_id)
        .maybeSingle();
      if (inv) {
        await supabase.from('subscription_invoices').update({ status: 'failed' }).eq('id', inv.id);
        if (inv.subscription_id) {
          await supabase.from('subscriptions').update({ status: 'past_due' }).eq('id', inv.subscription_id);
        }
      }
    } else if (eventType === 'subscription.charged' && subEntity?.id) {
      const now = new Date();
      await supabase
        .from('subscriptions')
        .update({
          status: 'active',
          current_period_start: now.toISOString(),
          current_period_end: subEntity.current_end
            ? new Date(Number(subEntity.current_end) * 1000).toISOString()
            : addPeriodMonths(now, 'monthly').toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('gateway_subscription_id', subEntity.id);
    } else if (eventType === 'subscription.cancelled' && subEntity?.id) {
      await supabase
        .from('subscriptions')
        .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
        .eq('gateway_subscription_id', subEntity.id);
    }

    await supabase
      .from('subscription_events')
      .update({ processed: true })
      .eq('gateway_event_id', gatewayEventId);

    res.status(200).json({ received: true });
  } catch (err: any) {
    console.error('[Webhook Razorpay error]:', err?.message || err);
    res.status(500).json({ error: 'Webhook processing error', code: 'WEBHOOK_ERROR' });
  }
});

export default router;
