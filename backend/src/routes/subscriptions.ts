import { Router, Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { authMiddleware, requireOwnerRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { isUUID } from '../utils/uuid.js';
import {
  addPeriodMonths,
  calculateCheckoutPricing,
  createGatewayOrder,
  EXTRA_PROPERTY_ANNUAL,
  EXTRA_PROPERTY_BEDS,
  EXTRA_PROPERTY_MONTHLY,
  getOwnerSubscriptionSummary,
  GST_PERCENT,
  listActivePlans,
  roundMoney,
  verifyRazorpayPaymentSignature,
} from '../services/subscriptionService.js';

export const plansRouter = Router();
export const subscriptionRouter = Router();

// Public: GET /api/plans
plansRouter.get('/', async (_req: Request, res: Response): Promise<void> => {
  try {
    const plans = await listActivePlans();
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json({
      plans: plans.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        priceMonthly: p.price_monthly,
        priceAnnual: p.price_annual,
        maxBeds: p.max_beds,
        maxHostels: p.max_hostels,
        maxStaff: p.max_staff,
        features: p.features,
      })),
      extraPropertyAddon: {
        priceMonthly: EXTRA_PROPERTY_MONTHLY,
        priceAnnual: EXTRA_PROPERTY_ANNUAL,
        bedsPerAddon: EXTRA_PROPERTY_BEDS,
      },
      gstPercent: GST_PERCENT,
      launchCoupon: {
        code: 'LAUNCH199',
        description: 'First 3 months at ₹199/mo on Starter',
      },
    });
  } catch (err: any) {
    console.error('[Plans GET error]:', err?.message || err);
    res.status(500).json({ error: 'Failed to load plans', code: 'PLANS_FETCH_ERROR' });
  }
});

// Protected owner-only billing routes below
subscriptionRouter.use(authMiddleware, requireOwnerRole);

// GET /api/subscription
subscriptionRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
      return;
    }
    const summary = await getOwnerSubscriptionSummary(userId);
    res.json(summary);
  } catch (err: any) {
    console.error('[Subscription GET error]:', err?.message || err);
    res.status(500).json({ error: 'Failed to load subscription', code: 'SUBSCRIPTION_FETCH_ERROR' });
  }
});

const checkoutSchema = z.object({
  planCode: z.enum(['starter', 'growth', 'pro']),
  cycle: z.enum(['monthly', 'annual']).default('monthly'),
  couponCode: z.string().trim().optional().nullable(),
  extraProperties: z.coerce.number().int().min(0).max(20).optional().default(0),
});

// POST /api/subscription/checkout
subscriptionRouter.post(
  '/checkout',
  validateBody(checkoutSchema),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      const { planCode, cycle, couponCode, extraProperties } = req.body as z.infer<typeof checkoutSchema>;
      const { data: plan, error: planErr } = await supabase
        .from('plans')
        .select('*')
        .eq('code', planCode)
        .eq('is_active', true)
        .single();

      if (planErr || !plan) {
        res.status(404).json({ error: 'Selected plan not found', code: 'PLAN_NOT_FOUND' });
        return;
      }

      let validCoupon: any = null;
      if (couponCode) {
        const cleanCode = couponCode.trim().toUpperCase();
        const { data: couponRow } = await supabase
          .from('coupons')
          .select('*')
          .eq('code', cleanCode)
          .eq('is_active', true)
          .maybeSingle();

        const nowMs = Date.now();
        const isExpired = couponRow?.valid_until && new Date(couponRow.valid_until).getTime() <= nowMs;
        const isMaxed =
          couponRow?.max_redemptions !== null &&
          couponRow?.max_redemptions !== undefined &&
          Number(couponRow.redeemed || 0) >= Number(couponRow.max_redemptions);

        if (!couponRow || isExpired || isMaxed) {
          res.status(400).json({ error: `Coupon "${cleanCode}" is invalid or expired`, code: 'INVALID_COUPON' });
          return;
        }
        if (cleanCode === 'LAUNCH199' && planCode !== 'starter') {
          res.status(400).json({
            error: 'Coupon LAUNCH199 is only valid on the Starter plan',
            code: 'COUPON_PLAN_MISMATCH',
          });
          return;
        }
        validCoupon = couponRow;
      }

      const pricing = calculateCheckoutPricing({
        plan: {
          ...plan,
          price_monthly: Number(plan.price_monthly),
          price_annual: Number(plan.price_annual),
          features: Array.isArray(plan.features) ? plan.features : [],
        },
        billingCycle: cycle,
        extraProperties,
        coupon: validCoupon,
      });

      const currentSub = await getOwnerSubscriptionSummary(userId);
      const periodStart = new Date();
      const periodEnd = addPeriodMonths(periodStart, cycle);

      const gatewayOrder = await createGatewayOrder({
        amountInInr: pricing.total,
        receipt: `hd_${userId.slice(0, 8)}_${Date.now()}`,
        notes: {
          ownerId: userId,
          planCode,
          cycle,
          extraProperties: String(extraProperties),
          couponCode: validCoupon?.code || '',
        },
      });

      const { data: invoice, error: invErr } = await supabase
        .from('subscription_invoices')
        .insert({
          subscription_id: currentSub.subscriptionId || null,
          owner_id: userId,
          amount: pricing.amount,
          gst_amount: pricing.gstAmount,
          total: pricing.total,
          status: 'pending',
          gateway_order_id: gatewayOrder.orderId,
          period_start: periodStart.toISOString(),
          period_end: periodEnd.toISOString(),
        })
        .select()
        .single();

      if (invErr) throw invErr;

      res.json({
        invoiceId: invoice.id,
        orderId: gatewayOrder.orderId,
        amountPaise: gatewayOrder.amountPaise,
        currency: gatewayOrder.currency,
        keyId: gatewayOrder.keyId,
        testMode: gatewayOrder.testMode,
        planCode,
        planName: plan.name,
        cycle,
        extraProperties,
        couponCode: validCoupon?.code || null,
        pricing,
      });
    } catch (err: any) {
      const gatewayDesc = err?.error?.description;
      const gatewayStatus = Number(err?.statusCode);
      const status =
        gatewayStatus === 429
          ? 429
          : gatewayStatus >= 400 && gatewayStatus < 500
            ? 400
            : 500;
      const msg =
        gatewayStatus === 429
          ? 'Payment gateway is temporarily busy (rate limit). Please wait a few seconds and try again.'
          : gatewayDesc || err?.message || 'Failed to initiate checkout';
      console.error('[Subscription checkout error]:', msg, err);
      res.status(status).json({ error: msg, code: err?.error?.code || 'CHECKOUT_ERROR' });
    }
  }
);

const verifySchema = z.object({
  orderId: z.string().min(1),
  paymentId: z.string().min(1),
  signature: z.string().min(1),
  planCode: z.enum(['starter', 'growth', 'pro']),
  cycle: z.enum(['monthly', 'annual']).default('monthly'),
  extraProperties: z.coerce.number().int().min(0).max(20).optional().default(0),
  couponCode: z.string().trim().optional().nullable(),
});

// POST /api/subscription/verify
subscriptionRouter.post(
  '/verify',
  validateBody(verifySchema),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      const body = req.body as z.infer<typeof verifySchema>;
      const validSig = verifyRazorpayPaymentSignature(body.orderId, body.paymentId, body.signature);
      if (!validSig) {
        res.status(400).json({ error: 'Invalid Razorpay payment signature', code: 'INVALID_SIGNATURE' });
        return;
      }

      const { data: invoice } = await supabase
        .from('subscription_invoices')
        .select('*')
        .eq('gateway_order_id', body.orderId)
        .eq('owner_id', userId)
        .maybeSingle();

      if (!invoice) {
        res.status(404).json({ error: 'Matching checkout invoice not found', code: 'INVOICE_NOT_FOUND' });
        return;
      }

      const { data: plan } = await supabase
        .from('plans')
        .select('id, code')
        .eq('code', body.planCode)
        .single();

      if (!plan) {
        res.status(404).json({ error: 'Plan not found', code: 'PLAN_NOT_FOUND' });
        return;
      }

      const now = new Date();
      const periodEnd = addPeriodMonths(now, body.cycle);

      // Mark invoice paid idempotently
      if (invoice.status !== 'paid') {
        await supabase
          .from('subscription_invoices')
          .update({
            status: 'paid',
            gateway_payment_id: body.paymentId,
            paid_at: now.toISOString(),
            period_start: now.toISOString(),
            period_end: periodEnd.toISOString(),
          })
          .eq('id', invoice.id);

        if (body.couponCode) {
          const { data: couponRow } = await supabase
            .from('coupons')
            .select('code, redeemed')
            .eq('code', body.couponCode.trim().toUpperCase())
            .maybeSingle();
          if (couponRow) {
            await supabase
              .from('coupons')
              .update({ redeemed: Number(couponRow.redeemed || 0) + 1 })
              .eq('code', couponRow.code);
          }
        }
      }

      const summary = await getOwnerSubscriptionSummary(userId);
      await supabase
        .from('subscriptions')
        .update({
          plan_id: plan.id,
          billing_cycle: body.cycle,
          status: 'active',
          trial_ends_at: null,
          cancel_at_period_end: false,
          extra_properties: body.extraProperties,
          coupon_code: body.couponCode ? body.couponCode.trim().toUpperCase() : null,
          current_period_start: now.toISOString(),
          current_period_end: periodEnd.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('id', summary.subscriptionId);

      const updatedSummary = await getOwnerSubscriptionSummary(userId);
      res.json({
        success: true,
        subscription: updatedSummary,
      });
    } catch (err: any) {
      console.error('[Subscription verify error]:', err?.message || err);
      res.status(500).json({ error: err?.message || 'Verification failed', code: 'VERIFY_ERROR' });
    }
  }
);

// POST /api/subscription/cancel
subscriptionRouter.post('/cancel', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
      return;
    }
    const summary = await getOwnerSubscriptionSummary(userId);
    if (summary.plan.code === 'free') {
      res.status(400).json({ error: 'Free plan does not have an active paid subscription to cancel.', code: 'ALREADY_FREE' });
      return;
    }

    await supabase
      .from('subscriptions')
      .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
      .eq('id', summary.subscriptionId);

    res.json({
      success: true,
      subscription: await getOwnerSubscriptionSummary(userId),
    });
  } catch (err: any) {
    console.error('[Subscription cancel error]:', err?.message || err);
    res.status(500).json({ error: 'Failed to cancel subscription', code: 'CANCEL_ERROR' });
  }
});

const changePlanSchema = z.object({
  planCode: z.enum(['free', 'starter', 'growth', 'pro']),
  cycle: z.enum(['monthly', 'annual']).optional(),
});

// POST /api/subscription/change-plan
subscriptionRouter.post(
  '/change-plan',
  validateBody(changePlanSchema),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      const { planCode, cycle } = req.body as z.infer<typeof changePlanSchema>;
      const summary = await getOwnerSubscriptionSummary(userId);
      const { data: targetPlan } = await supabase
        .from('plans')
        .select('*')
        .eq('code', planCode)
        .eq('is_active', true)
        .single();

      if (!targetPlan) {
        res.status(404).json({ error: 'Target plan not found', code: 'PLAN_NOT_FOUND' });
        return;
      }

      const nextCycle = cycle || summary.billingCycle;
      const isDowngrade = Number(targetPlan.price_monthly) < summary.plan.priceMonthly;

      if (isDowngrade) {
        if (
          summary.usage.beds > Number(targetPlan.max_beds) ||
          summary.usage.hostels > Number(targetPlan.max_hostels) ||
          summary.usage.staff > Number(targetPlan.max_staff)
        ) {
          res.status(409).json({
            error: `Cannot downgrade to ${targetPlan.name}: current usage (${summary.usage.beds} beds, ${summary.usage.hostels} hostels) exceeds ${targetPlan.name} limits (${targetPlan.max_beds} beds, ${targetPlan.max_hostels} hostels).`,
            code: 'USAGE_EXCEEDS_TARGET_LIMITS',
            usage: summary.usage,
            targetLimits: {
              beds: targetPlan.max_beds,
              hostels: targetPlan.max_hostels,
              staff: targetPlan.max_staff,
            },
          });
          return;
        }

        if (planCode === 'free') {
          await supabase
            .from('subscriptions')
            .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
            .eq('id', summary.subscriptionId);

          res.json({
            action: 'scheduled_period_end',
            message: `Your plan is scheduled to move to Free at period end (${summary.currentPeriodEnd}).`,
            subscription: await getOwnerSubscriptionSummary(userId),
          });
          return;
        }
      }

      // Compute prorated credit estimate for upgrades
      const totalPeriodMs = Math.max(
        1,
        new Date(summary.currentPeriodEnd).getTime() - new Date(summary.currentPeriodStart).getTime()
      );
      const remainingMs = Math.max(0, new Date(summary.currentPeriodEnd).getTime() - Date.now());
      const currentPeriodPrice =
        summary.billingCycle === 'annual' ? summary.plan.priceAnnual : summary.plan.priceMonthly;
      const proratedCredit =
        summary.status === 'active' && summary.plan.code !== 'free'
          ? roundMoney((currentPeriodPrice * remainingMs) / totalPeriodMs)
          : 0;

      res.json({
        action: isDowngrade ? 'downgrade_eligible' : 'upgrade_requires_checkout',
        targetPlan: planCode,
        cycle: nextCycle,
        proratedCreditInr: proratedCredit,
        subscription: summary,
      });
    } catch (err: any) {
      console.error('[Subscription change-plan error]:', err?.message || err);
      res.status(500).json({ error: 'Failed to evaluate plan change', code: 'CHANGE_PLAN_ERROR' });
    }
  }
);

// GET /api/subscription/invoices
subscriptionRouter.get('/invoices', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
      return;
    }

    const { data, error } = await supabase
      .from('subscription_invoices')
      .select('*')
      .eq('owner_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json(
      (data || []).map((inv: any) => ({
        id: inv.id,
        subscriptionId: inv.subscription_id,
        amount: Number(inv.amount),
        gstAmount: Number(inv.gst_amount),
        total: Number(inv.total),
        status: inv.status,
        gatewayOrderId: inv.gateway_order_id,
        gatewayPaymentId: inv.gateway_payment_id,
        periodStart: inv.period_start,
        periodEnd: inv.period_end,
        paidAt: inv.paid_at,
        createdAt: inv.created_at,
      }))
    );
  } catch (err: any) {
    console.error('[Subscription invoices GET error]:', err?.message || err);
    res.status(500).json({ error: 'Failed to load billing invoices', code: 'INVOICES_FETCH_ERROR' });
  }
});

// GET /api/subscription/invoices/:id/pdf
subscriptionRouter.get('/invoices/:id/pdf', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { id } = req.params;
    if (!userId || !isUUID(id)) {
      res.status(400).json({ error: 'Invalid invoice request', code: 'INVALID_REQUEST' });
      return;
    }

    const { data: invoice } = await supabase
      .from('subscription_invoices')
      .select('*')
      .eq('id', id)
      .eq('owner_id', userId)
      .maybeSingle();

    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found', code: 'INVOICE_NOT_FOUND' });
      return;
    }

    const doc = new PDFDocument({ margin: 50 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="HostelDesk-Invoice-${invoice.id.slice(0, 8)}.pdf"`);
    doc.pipe(res);

    doc.fontSize(20).text('HostelDesk Subscription Invoice', { align: 'left' });
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor('#555').text(`Invoice ID: ${invoice.id}`);
    doc.text(`Billed To: ${req.user?.name || 'Owner'} (${req.user?.email || ''})`);
    doc.text(`Status: ${String(invoice.status || '').toUpperCase()}`);
    doc.text(`Date: ${new Date(invoice.paid_at || invoice.created_at).toLocaleDateString('en-IN')}`);
    doc.moveDown();

    doc.fillColor('#000').fontSize(12).text('Billing Summary');
    doc.moveDown(0.4);
    doc.fontSize(11);
    doc.text(`Subtotal (Taxable): INR ${Number(invoice.amount).toFixed(2)}`);
    doc.text(`GST (18%):          INR ${Number(invoice.gst_amount).toFixed(2)}`);
    doc.font('Helvetica-Bold').text(`Total Amount:       INR ${Number(invoice.total).toFixed(2)}`);
    doc.font('Helvetica').moveDown();
    if (invoice.gateway_payment_id) {
      doc.fontSize(9).fillColor('#666').text(`Payment Ref: ${invoice.gateway_payment_id}`);
    }
    doc.end();
  } catch (err: any) {
    console.error('[Subscription invoice PDF error]:', err?.message || err);
    res.status(500).json({ error: 'Failed to generate PDF invoice', code: 'PDF_ERROR' });
  }
});
