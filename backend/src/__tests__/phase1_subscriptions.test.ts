import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { supabase } from '../db/supabase.js';
import { JWT_SECRET } from '../config/jwt.js';
import {
  addPeriodMonths,
  calculateCheckoutPricing,
  getOwnerSubscriptionSummary,
  getRazorpayConfig,
  provisionSignupSubscription,
} from '../services/subscriptionService.js';
import { enforceLimit, requireFeature } from '../middleware/planGuard.js';
import { authMiddleware } from '../middleware/auth.js';
import { plansRouter, subscriptionRouter } from '../routes/subscriptions.js';
import webhookRoutes from '../routes/webhooks.js';

const hasLiveSupabase = Boolean(
  process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.SUPABASE_URL.includes('placeholder') &&
    !process.env.SUPABASE_URL.includes('your-project')
);

describe.skipIf(!hasLiveSupabase)('Phase 1 Subscription Module Suite', () => {
  const ts = Date.now();
  let ownerAId = '';
  let ownerBId = '';
  let hostelAId = '';
  let tokenA = '';
  let tokenB = '';
  const createdEventIds: string[] = [];

  const testApp = express();
  testApp.use('/api/webhooks', express.raw({ type: 'application/json' }), webhookRoutes);
  testApp.use(express.json());
  testApp.use('/api/plans', plansRouter);
  testApp.use('/api/subscription', subscriptionRouter);
  testApp.post(
    '/api/test-room-limit',
    authMiddleware,
    enforceLimit('beds', (req) => Number(req.body?.capacity || 1)),
    (_req, res) => res.status(201).json({ ok: true })
  );
  testApp.post(
    '/api/test-feature-whatsapp',
    authMiddleware,
    requireFeature('whatsapp'),
    (_req, res) => res.status(200).json({ ok: true })
  );

  beforeAll(async () => {
    const { data: uA } = await supabase
      .from('users')
      .insert({ email: `sub_a_${ts}@example.com`, password_hash: 'h', full_name: 'Sub Owner A', global_role: 'owner' })
      .select('id')
      .single();
    const { data: uB } = await supabase
      .from('users')
      .insert({ email: `sub_b_${ts}@example.com`, password_hash: 'h', full_name: 'Sub Owner B', global_role: 'owner' })
      .select('id')
      .single();

    ownerAId = uA!.id;
    ownerBId = uB!.id;
    tokenA = jwt.sign({ id: ownerAId, email: `sub_a_${ts}@example.com`, name: 'Sub Owner A' }, JWT_SECRET);
    tokenB = jwt.sign({ id: ownerBId, email: `sub_b_${ts}@example.com`, name: 'Sub Owner B' }, JWT_SECRET);

    await provisionSignupSubscription(ownerAId);
    await provisionSignupSubscription(ownerBId);

    const { data: hA } = await supabase
      .from('hostels')
      .insert({
        owner_id: ownerAId,
        name: 'Sub Branch A',
        code: `SB${ts}`.slice(0, 14),
        type: 'Boys',
        fssai_registration_number: '13626011000555',
      })
      .select('id')
      .single();
    hostelAId = hA!.id;

    // Seed 30 beds (3 rooms of capacity 10) on Owner A (Starter trial max_beds = 30)
    await supabase.from('rooms').insert([
      { hostel_id: hostelAId, room_number: 'S1', type: 'Sharing', capacity: 10, occupied: 0, rent: 5000, floor: 1 },
      { hostel_id: hostelAId, room_number: 'S2', type: 'Sharing', capacity: 10, occupied: 0, rent: 5000, floor: 1 },
      { hostel_id: hostelAId, room_number: 'S3', type: 'Sharing', capacity: 10, occupied: 0, rent: 5000, floor: 1 },
    ]);
  });

  afterAll(async () => {
    for (const eid of createdEventIds) {
      await supabase.from('subscription_events').delete().eq('gateway_event_id', eid);
    }
    if (hostelAId) {
      await supabase.from('rooms').delete().eq('hostel_id', hostelAId);
      await supabase.from('hostels').delete().eq('id', hostelAId);
    }
    if (ownerAId) {
      await supabase.from('subscription_invoices').delete().eq('owner_id', ownerAId);
      await supabase.from('subscriptions').delete().eq('owner_id', ownerAId);
      await supabase.from('users').delete().eq('id', ownerAId);
    }
    if (ownerBId) {
      await supabase.from('subscription_invoices').delete().eq('owner_id', ownerBId);
      await supabase.from('subscriptions').delete().eq('owner_id', ownerBId);
      await supabase.from('users').delete().eq('id', ownerBId);
    }
  });

  it('calculates LAUNCH199 discount, extra property add-on, and 18% GST accurately', () => {
    const starterPlan = {
      id: '1',
      code: 'starter',
      name: 'Starter',
      price_monthly: 299,
      price_annual: 2990,
      max_beds: 30,
      max_hostels: 1,
      max_staff: 1,
      features: [],
      is_active: true,
    };

    const promo = calculateCheckoutPricing({
      plan: starterPlan,
      billingCycle: 'monthly',
      coupon: { code: 'LAUNCH199', flat_off: 100, months: 3 },
      gstPercent: 18,
    });
    expect(promo.amount).toBe(199);
    expect(promo.gstAmount).toBe(35.82);
    expect(promo.total).toBe(234.82);

    const annual = calculateCheckoutPricing({
      plan: starterPlan,
      billingCycle: 'annual',
      extraProperties: 1,
      gstPercent: 18,
    });
    expect(annual.amount).toBe(2990 + 14990);
    expect(annual.gstAmount).toBe(3236.4);
    expect(annual.total).toBe(21216.4);
  });

  it('gives new signup 14-day starter trial and blocks 31st bed with 402 LIMIT_REACHED', async () => {
    const summaryRes = await request(testApp)
      .get('/api/subscription')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.plan.code).toBe('starter');
    expect(summaryRes.body.status).toBe('trialing');
    expect(summaryRes.body.usage.beds).toBe(30);
    expect(summaryRes.body.limits.beds).toBe(30);

    // 31st bed must trigger 402 LIMIT_REACHED
    const limitRes = await request(testApp)
      .post('/api/test-room-limit')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacity: 1 });
    expect(limitRes.status).toBe(402);
    expect(limitRes.body.code).toBe('LIMIT_REACHED');
    expect(limitRes.body.limit).toBe(30);
    expect(limitRes.body.used).toBe(30);
    expect(limitRes.body.upgradeTo).toBe('growth');

    // Locked Growth feature triggers 402 FEATURE_LOCKED
    const featRes = await request(testApp)
      .post('/api/test-feature-whatsapp')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(featRes.status).toBe(402);
    expect(featRes.body.code).toBe('FEATURE_LOCKED');
    expect(featRes.body.requiredPlan).toBe('growth');
  });

  it('activates annual plan (+12 months) with GST invoice and enforces idempotent webhooks + cross-owner isolation', async () => {
    const checkoutRes = await request(testApp)
      .post('/api/subscription/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ planCode: 'growth', cycle: 'annual' });
    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.body.pricing.amount).toBe(5990);
    expect(checkoutRes.body.pricing.gstAmount).toBe(1078.2);
    expect(checkoutRes.body.pricing.total).toBe(7068.2);

    const orderId = checkoutRes.body.orderId;
    const invoiceId = checkoutRes.body.invoiceId;
    const paymentId = `pay_test_${ts}`;
    const { keySecret } = getRazorpayConfig();
    const signature = crypto
      .createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await request(testApp)
      .post('/api/subscription/verify')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        orderId,
        paymentId,
        signature,
        planCode: 'growth',
        cycle: 'annual',
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.subscription.plan.code).toBe('growth');
    expect(verifyRes.body.subscription.billingCycle).toBe('annual');
    const periodDiffDays = Math.round(
      (new Date(verifyRes.body.subscription.currentPeriodEnd).getTime() -
        new Date(verifyRes.body.subscription.currentPeriodStart).getTime()) /
        (24 * 60 * 60 * 1000)
    );
    expect(periodDiffDays).toBeGreaterThanOrEqual(365);

    // Cross-owner isolation: Owner B cannot download Owner A's invoice PDF
    const crossPdf = await request(testApp)
      .get(`/api/subscription/invoices/${invoiceId}/pdf`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossPdf.status).toBe(404);

    // Replayed Razorpay webhook must be idempotent
    process.env.RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || 'hosteldesk_test_webhook_secret';
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET.trim();
    const eventId = `evt_test_${ts}`;
    createdEventIds.push(eventId);
    const raw = JSON.stringify({
      event_id: eventId,
      event: 'payment.captured',
      payload: { payment: { entity: { id: paymentId, order_id: orderId, notes: { planCode: 'growth', cycle: 'annual' } } } },
    });
    const wSig = crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex');
    const w1 = await request(testApp)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', wSig)
      .set('x-razorpay-event-id', eventId)
      .send(raw);
    expect(w1.status).toBe(200);

    const w2 = await request(testApp)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', wSig)
      .set('x-razorpay-event-id', eventId)
      .send(raw);
    expect(w2.status).toBe(200);
    expect(w2.body.idempotent).toBe(true);

    // Expired trial falls back cleanly to Free without deleting Owner A's existing 30 beds
    const pastIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const { data: freePlan } = await supabase.from('plans').select('id').eq('code', 'starter').single();
    await supabase
      .from('subscriptions')
      .update({ plan_id: freePlan!.id, status: 'trialing', trial_ends_at: pastIso })
      .eq('owner_id', ownerAId);

    const postExpiry = await getOwnerSubscriptionSummary(ownerAId);
    expect(postExpiry.plan.code).toBe('free');
    expect(postExpiry.limits.beds).toBe(10);
    expect(postExpiry.usage.beds).toBe(30); // zero data lost!
    expect(addPeriodMonths(new Date('2026-01-01T00:00:00Z'), 'annual').getUTCFullYear()).toBe(2027);
  });
});
