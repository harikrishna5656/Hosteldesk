import crypto from 'crypto';
import Razorpay from 'razorpay';
import { supabase } from '../db/supabase.js';

export const TRIAL_DAYS = Math.max(1, Number(process.env.TRIAL_DAYS || 14));
export const GST_PERCENT = Math.max(0, Number(process.env.GST_PERCENT || 18));
export const EXTRA_PROPERTY_MONTHLY = 1499;
export const EXTRA_PROPERTY_ANNUAL = 14990;
export const EXTRA_PROPERTY_BEDS = 150;

export interface PlanRecord {
  id: string;
  code: 'free' | 'starter' | 'growth' | 'pro' | string;
  name: string;
  price_monthly: number;
  price_annual: number;
  max_beds: number;
  max_hostels: number;
  max_staff: number;
  features: string[];
  is_active: boolean;
}

export interface SubscriptionSummary {
  subscriptionId: string;
  ownerId: string;
  plan: {
    id: string;
    code: string;
    name: string;
    priceMonthly: number;
    priceAnnual: number;
    maxBeds: number;
    maxHostels: number;
    maxStaff: number;
    features: string[];
  };
  status: 'trialing' | 'active' | 'past_due' | 'cancelled';
  billingCycle: 'monthly' | 'annual';
  trialEndsAt: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  extraProperties: number;
  couponCode: string | null;
  daysLeft: number;
  usage: {
    beds: number;
    hostels: number;
    staff: number;
  };
  limits: {
    beds: number;
    hostels: number;
    staff: number;
  };
  features: string[];
}

export function roundMoney(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function addPeriodMonths(fromDate: Date, billingCycle: 'monthly' | 'annual'): Date {
  const next = new Date(fromDate);
  if (billingCycle === 'annual') {
    next.setUTCMonth(next.getUTCMonth() + 12);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next;
}

export function calculateCheckoutPricing(params: {
  plan: PlanRecord;
  billingCycle: 'monthly' | 'annual';
  extraProperties?: number;
  coupon?: {
    code: string;
    percent_off?: number | null;
    flat_off?: number | null;
    months?: number | null;
  } | null;
  gstPercent?: number;
}) {
  const extraProps = Math.max(0, Math.floor(params.extraProperties || 0));
  const gstPct = params.gstPercent ?? GST_PERCENT;
  const basePrice =
    params.billingCycle === 'annual'
      ? Number(params.plan.price_annual)
      : Number(params.plan.price_monthly);
  const addonPrice =
    (params.billingCycle === 'annual' ? EXTRA_PROPERTY_ANNUAL : EXTRA_PROPERTY_MONTHLY) * extraProps;
  const subtotal = roundMoney(basePrice + addonPrice);

  let discount = 0;
  if (params.coupon && basePrice > 0) {
    if (params.coupon.percent_off && Number(params.coupon.percent_off) > 0) {
      discount = roundMoney((basePrice * Number(params.coupon.percent_off)) / 100);
    } else if (params.coupon.flat_off && Number(params.coupon.flat_off) > 0) {
      const flat =
        params.billingCycle === 'annual'
          ? Number(params.coupon.flat_off) * Math.min(12, Number(params.coupon.months || 1))
          : Number(params.coupon.flat_off);
      discount = roundMoney(Math.min(basePrice, flat));
    }
  }

  const amount = roundMoney(Math.max(0, subtotal - discount));
  const gstAmount = roundMoney((amount * gstPct) / 100);
  const total = roundMoney(amount + gstAmount);

  return {
    basePrice,
    addonPrice,
    subtotal,
    discount,
    amount,
    gstAmount,
    total,
  };
}

export function getRazorpayConfig(): { keyId: string; keySecret: string; isTestFallback: boolean } {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) {
    return {
      keyId: 'rzp_test_hosteldesk_demo',
      keySecret: 'hosteldesk_test_secret_demo',
      isTestFallback: true,
    };
  }
  return { keyId, keySecret, isTestFallback: false };
}

export async function createGatewayOrder(params: {
  amountInInr: number;
  receipt: string;
  notes: Record<string, string>;
}): Promise<{ orderId: string; amountPaise: number; currency: string; keyId: string; testMode: boolean }> {
  const { keyId, keySecret, isTestFallback } = getRazorpayConfig();
  const amountPaise = Math.max(100, Math.round(params.amountInInr * 100));

  if (isTestFallback) {
    return {
      orderId: `order_test_${crypto.randomBytes(8).toString('hex')}`,
      amountPaise,
      currency: 'INR',
      keyId,
      testMode: true,
    };
  }

  const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
  const order = await rzp.orders.create({
    amount: amountPaise,
    currency: 'INR',
    receipt: params.receipt.slice(0, 40),
    notes: params.notes,
  });

  return {
    orderId: order.id,
    amountPaise: Number(order.amount),
    currency: order.currency || 'INR',
    keyId,
    testMode: keyId.startsWith('rzp_test_'),
  };
}

export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const { keySecret } = getRazorpayConfig();
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(signature || '', 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
  const secret = (process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

let cachedPlans: { items: PlanRecord[]; expiresAt: number } | null = null;
const PLANS_CACHE_TTL_MS = 5 * 60 * 1000;

export async function listActivePlans(): Promise<PlanRecord[]> {
  if (cachedPlans && Date.now() < cachedPlans.expiresAt) {
    return cachedPlans.items;
  }

  const { data, error } = await supabase
    .from('plans')
    .select('id, code, name, price_monthly, price_annual, max_beds, max_hostels, max_staff, features, is_active')
    .eq('is_active', true)
    .order('price_monthly', { ascending: true });

  if (error) throw error;
  const items = (data || []).map((p: any) => ({
    ...p,
    price_monthly: Number(p.price_monthly),
    price_annual: Number(p.price_annual),
    features: Array.isArray(p.features) ? p.features : [],
  }));
  cachedPlans = { items, expiresAt: Date.now() + PLANS_CACHE_TTL_MS };
  return items;
}

export async function provisionSignupSubscription(ownerId: string): Promise<void> {
  const { data: existing } = await supabase
    .from('subscriptions')
    .select('id')
    .eq('owner_id', ownerId)
    .in('status', ['trialing', 'active', 'past_due'])
    .maybeSingle();

  if (existing) return;

  const { data: starterPlan } = await supabase
    .from('plans')
    .select('id, code')
    .eq('code', 'starter')
    .maybeSingle();

  const { data: freePlan } = await supabase
    .from('plans')
    .select('id, code')
    .eq('code', 'free')
    .maybeSingle();

  const targetPlan = starterPlan || freePlan;
  if (!targetPlan) return;

  const now = new Date();
  const isStarterTrial = targetPlan.code === 'starter' && TRIAL_DAYS > 0;
  const trialEnds = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
  const periodEnd = isStarterTrial
    ? trialEnds
    : new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000);

  await supabase.from('subscriptions').insert({
    owner_id: ownerId,
    plan_id: targetPlan.id,
    billing_cycle: 'monthly',
    status: isStarterTrial ? 'trialing' : 'active',
    trial_ends_at: isStarterTrial ? trialEnds.toISOString() : null,
    current_period_start: now.toISOString(),
    current_period_end: periodEnd.toISOString(),
  });
}

async function downgradeToFreePlan(subscriptionId: string): Promise<void> {
  const { data: freePlan } = await supabase
    .from('plans')
    .select('id')
    .eq('code', 'free')
    .single();
  if (!freePlan) return;

  const now = new Date();
  const farFuture = new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000);
  await supabase
    .from('subscriptions')
    .update({
      plan_id: freePlan.id,
      billing_cycle: 'monthly',
      status: 'active',
      trial_ends_at: null,
      cancel_at_period_end: false,
      extra_properties: 0,
      coupon_code: null,
      current_period_start: now.toISOString(),
      current_period_end: farFuture.toISOString(),
      updated_at: now.toISOString(),
    })
    .eq('id', subscriptionId);
}

export async function getOwnerSubscriptionSummary(ownerId: string): Promise<SubscriptionSummary> {
  const { data: subRows, error: subErr } = await supabase
    .from('subscriptions')
    .select('*, plan:plans(*)')
    .eq('owner_id', ownerId)
    .in('status', ['trialing', 'active', 'past_due'])
    .limit(1);

  if (subErr) throw subErr;
  let sub: any = subRows?.[0] || null;

  if (!sub) {
    await provisionSignupSubscription(ownerId);
    const { data: retryRows } = await supabase
      .from('subscriptions')
      .select('*, plan:plans(*)')
      .eq('owner_id', ownerId)
      .in('status', ['trialing', 'active', 'past_due'])
      .limit(1);
    sub = retryRows?.[0] || null;
  }

  // Enforce expiry transition cleanly without data deletion
  if (sub) {
    const nowMs = Date.now();
    const isExpiredTrial =
      sub.status === 'trialing' &&
      sub.trial_ends_at &&
      new Date(sub.trial_ends_at).getTime() <= nowMs;
    const isCancelledPeriodEnded =
      sub.cancel_at_period_end &&
      sub.plan?.code !== 'free' &&
      new Date(sub.current_period_end).getTime() <= nowMs;
    const isPastDueGraceExpired =
      sub.status === 'past_due' &&
      new Date(sub.current_period_end).getTime() + 7 * 24 * 60 * 60 * 1000 <= nowMs;

    if (isExpiredTrial || isCancelledPeriodEnded || isPastDueGraceExpired) {
      await downgradeToFreePlan(sub.id);
      const { data: refreshed } = await supabase
        .from('subscriptions')
        .select('*, plan:plans(*)')
        .eq('id', sub.id)
        .single();
      if (refreshed) sub = refreshed;
    }
  }

  const plan = sub?.plan || {
    id: '',
    code: 'free',
    name: 'Free',
    price_monthly: 0,
    price_annual: 0,
    max_beds: 10,
    max_hostels: 1,
    max_staff: 0,
    features: ['core', 'basic_ledger', 'csv_export'],
  };

  // Compute real live resource usage across owned hostels
  const { data: hostels } = await supabase
    .from('hostels')
    .select('id')
    .eq('owner_id', ownerId);
  const ownedHostelIds = (hostels || []).map((h: any) => h.id);

  let bedsUsed = 0;
  let staffUsed = 0;
  if (ownedHostelIds.length > 0) {
    const [{ data: rooms }, { count: staffCount }] = await Promise.all([
      supabase.from('rooms').select('capacity').in('hostel_id', ownedHostelIds),
      supabase
        .from('hostel_staff')
        .select('id', { count: 'exact', head: true })
        .in('hostel_id', ownedHostelIds),
    ]);
    bedsUsed = (rooms || []).reduce((acc: number, r: any) => acc + (Number(r.capacity) || 0), 0);
    staffUsed = staffCount || 0;
  }

  const extraProps = Number(sub?.extra_properties || 0);
  const effectiveMaxBeds = Number(plan.max_beds) + extraProps * EXTRA_PROPERTY_BEDS;
  const effectiveMaxHostels = Number(plan.max_hostels) + extraProps;
  const effectiveMaxStaff = Number(plan.max_staff);
  const features: string[] = Array.isArray(plan.features) ? plan.features : [];

  const targetDateStr =
    sub?.status === 'trialing' && sub?.trial_ends_at
      ? sub.trial_ends_at
      : sub?.current_period_end || new Date().toISOString();
  const daysLeft =
    plan.code === 'free'
      ? 0
      : Math.max(0, Math.ceil((new Date(targetDateStr).getTime() - Date.now()) / (24 * 60 * 60 * 1000)));

  return {
    subscriptionId: sub?.id || '',
    ownerId,
    plan: {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      priceMonthly: Number(plan.price_monthly),
      priceAnnual: Number(plan.price_annual),
      maxBeds: Number(plan.max_beds),
      maxHostels: Number(plan.max_hostels),
      maxStaff: Number(plan.max_staff),
      features,
    },
    status: sub?.status || 'active',
    billingCycle: sub?.billing_cycle || 'monthly',
    trialEndsAt: sub?.trial_ends_at || null,
    currentPeriodStart: sub?.current_period_start || new Date().toISOString(),
    currentPeriodEnd: sub?.current_period_end || new Date().toISOString(),
    cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
    extraProperties: extraProps,
    couponCode: sub?.coupon_code || null,
    daysLeft,
    usage: {
      beds: bedsUsed,
      hostels: ownedHostelIds.length,
      staff: staffUsed,
    },
    limits: {
      beds: effectiveMaxBeds,
      hostels: effectiveMaxHostels,
      staff: effectiveMaxStaff,
    },
    features,
  };
}
