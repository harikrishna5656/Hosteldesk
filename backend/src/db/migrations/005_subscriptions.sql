-- ====================================================================
-- Phase 1: Subscription Module (Plans, Subscriptions, Invoices, Coupons, Webhooks)
-- Rollback notes:
--   DROP TABLE IF EXISTS public.subscription_events;
--   DROP TABLE IF EXISTS public.subscription_invoices;
--   DROP TABLE IF EXISTS public.subscriptions;
--   DROP TABLE IF EXISTS public.coupons;
--   DROP TABLE IF EXISTS public.plans;
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  price_monthly NUMERIC(10, 2) NOT NULL DEFAULT 0,
  price_annual NUMERIC(10, 2) NOT NULL DEFAULT 0,
  max_beds INT NOT NULL,
  max_hostels INT NOT NULL,
  max_staff INT NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.plans(id),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'annual')),
  status TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled')),
  trial_ends_at TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  cancel_at_period_end BOOLEAN DEFAULT false,
  extra_properties INT NOT NULL DEFAULT 0,
  coupon_code TEXT,
  gateway TEXT DEFAULT 'razorpay',
  gateway_subscription_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_live_sub_per_owner
  ON public.subscriptions(owner_id)
  WHERE status IN ('trialing', 'active', 'past_due');

CREATE TABLE IF NOT EXISTS public.subscription_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL,
  gst_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total NUMERIC(10, 2) NOT NULL,
  status TEXT CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_owner_id ON public.subscription_invoices(owner_id);

CREATE TABLE IF NOT EXISTS public.coupons (
  code TEXT PRIMARY KEY,
  percent_off INT,
  flat_off NUMERIC(10, 2),
  months INT DEFAULT 1,
  max_redemptions INT,
  redeemed INT DEFAULT 0,
  valid_until TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.subscription_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway_event_id TEXT UNIQUE,
  type TEXT,
  payload JSONB,
  processed BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed Plans (enable only currently shipped features per Spec Section 1.1)
INSERT INTO public.plans (code, name, price_monthly, price_annual, max_beds, max_hostels, max_staff, features, is_active)
VALUES
  ('free', 'Free', 0, 0, 10, 1, 0, '["core","basic_ledger","csv_export"]'::jsonb, true),
  ('starter', 'Starter', 299, 2990, 30, 1, 1, '["core","basic_ledger","csv_export","email_reminders","compliance_fields","refund_calc"]'::jsonb, true),
  ('growth', 'Growth', 599, 5990, 75, 2, 3, '["core","basic_ledger","csv_export","email_reminders","compliance_fields","refund_calc"]'::jsonb, true),
  ('pro', 'Pro', 999, 9990, 150, 5, 10, '["core","basic_ledger","csv_export","email_reminders","compliance_fields","refund_calc","multi_branch_dashboard","priority_support"]'::jsonb, true)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  price_monthly = EXCLUDED.price_monthly,
  price_annual = EXCLUDED.price_annual,
  max_beds = EXCLUDED.max_beds,
  max_hostels = EXCLUDED.max_hostels,
  max_staff = EXCLUDED.max_staff,
  features = EXCLUDED.features,
  is_active = EXCLUDED.is_active;

-- Seed Launch Coupon: first 3 months at Rs 199 on Starter (Rs 100 flat off monthly price 299)
INSERT INTO public.coupons (code, percent_off, flat_off, months, max_redemptions, redeemed, valid_until, is_active)
VALUES ('LAUNCH199', NULL, 100, 3, 1000, 0, NOW() + INTERVAL '365 days', true)
ON CONFLICT (code) DO NOTHING;

-- Backfill all existing users without a live subscription to Free plan
INSERT INTO public.subscriptions (
  owner_id,
  plan_id,
  billing_cycle,
  status,
  current_period_start,
  current_period_end
)
SELECT
  u.id,
  p.id,
  'monthly',
  'active',
  NOW(),
  NOW() + INTERVAL '100 years'
FROM public.users u
CROSS JOIN public.plans p
WHERE p.code = 'free'
  AND NOT EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.owner_id = u.id
      AND s.status IN ('trialing', 'active', 'past_due')
  );

-- Enable RLS as defence-in-depth (service_role bypasses cleanly)
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
