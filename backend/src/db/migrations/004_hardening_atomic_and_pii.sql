-- ====================================================================
-- Phase 0: Reliability, Atomic Check-in/Checkout RPC, PII & Auth Hardening
-- Rollback notes:
--   DROP FUNCTION IF EXISTS public.checkin_tenant(...);
--   DROP FUNCTION IF EXISTS public.checkout_tenant(...);
--   DROP TABLE IF EXISTS public.email_retry_queue;
--   DROP TABLE IF EXISTS public.refresh_tokens;
--   ALTER TABLE public.tenants DROP COLUMN IF EXISTS aadhaar_last4, ...;
-- ====================================================================

-- 1. Tenants PII & Optional Email columns
ALTER TABLE public.tenants
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN email SET DEFAULT '';

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS aadhaar_last4 VARCHAR(4),
  ADD COLUMN IF NOT EXISTS aadhaar_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS aadhaar_mime_type VARCHAR(100),
  ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_opt_in BOOLEAN NOT NULL DEFAULT false;

-- 2. Auth Lockout & Refresh Tokens
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON public.refresh_tokens(user_id);

-- 3. Non-Blocking Email Retry Queue
CREATE TABLE IF NOT EXISTS public.email_retry_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hostel_id UUID REFERENCES public.hostels(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  type VARCHAR(60) NOT NULL DEFAULT 'checkin_welcome',
  recipient_email VARCHAR(255) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_retry_queue_pending
  ON public.email_retry_queue(status, next_retry_at);

-- 4. Atomic Check-In RPC (single transaction with FOR UPDATE room lock)
CREATE OR REPLACE FUNCTION public.checkin_tenant(
  p_hostel_id UUID,
  p_room_id UUID,
  p_room_number TEXT,
  p_name TEXT,
  p_phone TEXT,
  p_email TEXT DEFAULT '',
  p_check_in DATE DEFAULT CURRENT_DATE,
  p_rent_due DATE DEFAULT CURRENT_DATE,
  p_rent_amount NUMERIC(10, 2) DEFAULT 0,
  p_cycle_start_date DATE DEFAULT NULL,
  p_cycle_end_date DATE DEFAULT NULL,
  p_advance_amount NUMERIC(10, 2) DEFAULT 0,
  p_advance_paid BOOLEAN DEFAULT false,
  p_status TEXT DEFAULT 'active',
  p_paid BOOLEAN DEFAULT false,
  p_aadhaar_last4 TEXT DEFAULT NULL,
  p_consent_at TIMESTAMPTZ DEFAULT NULL,
  p_collect_advance BOOLEAN DEFAULT false,
  p_advance_method TEXT DEFAULT 'UPI',
  p_collect_rent BOOLEAN DEFAULT false,
  p_rent_method TEXT DEFAULT 'UPI'
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_room RECORD;
  v_tenant RECORD;
  v_new_occupied INTEGER;
  v_new_status TEXT;
  v_adv_pay RECORD;
  v_rent_pay RECORD;
  v_payments JSONB := '[]'::jsonb;
BEGIN
  IF p_room_id IS NOT NULL THEN
    SELECT id, room_number, type, capacity, occupied, floor, status
      INTO v_room
      FROM public.rooms
      WHERE id = p_room_id AND hostel_id = p_hostel_id
      FOR UPDATE;
  ELSE
    SELECT id, room_number, type, capacity, occupied, floor, status
      INTO v_room
      FROM public.rooms
      WHERE hostel_id = p_hostel_id AND room_number = TRIM(p_room_number)
      FOR UPDATE;
  END IF;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND: Room % not found in selected hostel branch', p_room_number
      USING ERRCODE = 'P0001';
  END IF;

  IF v_room.status = 'maintenance' THEN
    RAISE EXCEPTION 'ROOM_MAINTENANCE: Room % is currently under maintenance', v_room.room_number
      USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(v_room.occupied, 0) >= v_room.capacity THEN
    RAISE EXCEPTION 'ROOM_FULL: Room % is already at full capacity (%/% beds)', v_room.room_number, v_room.occupied, v_room.capacity
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.tenants (
    hostel_id,
    room_id,
    room_number,
    name,
    phone,
    email,
    check_in,
    rent_due,
    rent_amount,
    cycle_start_date,
    cycle_end_date,
    advance_amount,
    advance_paid,
    status,
    paid,
    aadhaar_last4,
    consent_at
  ) VALUES (
    p_hostel_id,
    v_room.id,
    v_room.room_number,
    TRIM(p_name),
    TRIM(p_phone),
    LOWER(TRIM(COALESCE(p_email, ''))),
    COALESCE(p_check_in, CURRENT_DATE),
    COALESCE(p_rent_due, CURRENT_DATE),
    GREATEST(0, COALESCE(p_rent_amount, 0)),
    p_cycle_start_date,
    p_cycle_end_date,
    GREATEST(0, COALESCE(p_advance_amount, 0)),
    COALESCE(p_advance_paid, false),
    COALESCE(NULLIF(p_status, ''), 'active'),
    COALESCE(p_paid, false),
    NULLIF(TRIM(COALESCE(p_aadhaar_last4, '')), ''),
    p_consent_at
  )
  RETURNING * INTO v_tenant;

  v_new_occupied := LEAST(v_room.capacity, COALESCE(v_room.occupied, 0) + 1);
  v_new_status := CASE WHEN v_new_occupied >= v_room.capacity THEN 'occupied' ELSE 'available' END;

  UPDATE public.rooms
     SET occupied = v_new_occupied,
         status = v_new_status
   WHERE id = v_room.id;

  IF COALESCE(p_collect_advance, false) AND COALESCE(p_advance_amount, 0) > 0 THEN
    INSERT INTO public.payments (
      hostel_id, tenant_id, tenant_name, room_number, amount, method, type, notes, date
    ) VALUES (
      p_hostel_id,
      v_tenant.id,
      v_tenant.name,
      v_tenant.room_number,
      ROUND(p_advance_amount::numeric, 2),
      COALESCE(NULLIF(p_advance_method, ''), 'UPI'),
      'Advance',
      'Security deposit / Advance collected at check-in for Room ' || v_tenant.room_number,
      COALESCE(p_check_in, CURRENT_DATE)
    )
    RETURNING * INTO v_adv_pay;
    v_payments := v_payments || jsonb_build_array(to_jsonb(v_adv_pay));
  END IF;

  IF COALESCE(p_collect_rent, false) AND COALESCE(p_rent_amount, 0) > 0 THEN
    INSERT INTO public.payments (
      hostel_id, tenant_id, tenant_name, room_number, amount, method, type, notes, date
    ) VALUES (
      p_hostel_id,
      v_tenant.id,
      v_tenant.name,
      v_tenant.room_number,
      ROUND(p_rent_amount::numeric, 2),
      COALESCE(NULLIF(p_rent_method, ''), 'UPI'),
      'Rent',
      'First month rent collected at check-in for Room ' || v_tenant.room_number,
      COALESCE(p_check_in, CURRENT_DATE)
    )
    RETURNING * INTO v_rent_pay;
    v_payments := v_payments || jsonb_build_array(to_jsonb(v_rent_pay));
  END IF;

  RETURN jsonb_build_object(
    'tenant', to_jsonb(v_tenant),
    'room', jsonb_build_object(
      'id', v_room.id,
      'type', v_room.type,
      'capacity', v_room.capacity,
      'floor', v_room.floor,
      'occupied', v_new_occupied,
      'status', v_new_status
    ),
    'payments', v_payments
  );
END;
$$;

-- 5. Atomic Checkout RPC (vacate resident, free bed, record Advance Refund)
CREATE OR REPLACE FUNCTION public.checkout_tenant(
  p_tenant_id UUID,
  p_hostel_id UUID,
  p_return_date DATE DEFAULT CURRENT_DATE,
  p_refund_amount NUMERIC(10, 2) DEFAULT 0,
  p_maintenance_deduction NUMERIC(10, 2) DEFAULT 0,
  p_negligence_penalty NUMERIC(10, 2) DEFAULT 0,
  p_notice_status TEXT DEFAULT 'proper_notice',
  p_advance_notes TEXT DEFAULT NULL,
  p_refund_method TEXT DEFAULT 'UPI'
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_tenant RECORD;
  v_updated RECORD;
  v_room RECORD;
  v_refund_pay RECORD;
  v_new_occupied INTEGER;
  v_new_status TEXT;
BEGIN
  SELECT * INTO v_tenant
    FROM public.tenants
    WHERE id = p_tenant_id AND hostel_id = p_hostel_id
    FOR UPDATE;

  IF v_tenant.id IS NULL THEN
    RAISE EXCEPTION 'TENANT_NOT_FOUND: Tenant not found in owned hostel' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.tenants
     SET status = 'left',
         advance_returned = true,
         advance_return_date = COALESCE(p_return_date, CURRENT_DATE),
         advance_refund_amount = GREATEST(0, ROUND(COALESCE(p_refund_amount, 0)::numeric, 2)),
         maintenance_deduction = GREATEST(0, ROUND(COALESCE(p_maintenance_deduction, 0)::numeric, 2)),
         negligence_penalty = GREATEST(0, ROUND(COALESCE(p_negligence_penalty, 0)::numeric, 2)),
         notice_status = COALESCE(NULLIF(p_notice_status, ''), v_tenant.notice_status),
         advance_notes = COALESCE(p_advance_notes, v_tenant.advance_notes)
   WHERE id = v_tenant.id
   RETURNING * INTO v_updated;

  IF v_tenant.status <> 'left' THEN
    IF v_tenant.room_id IS NOT NULL THEN
      SELECT id, capacity, occupied, status INTO v_room FROM public.rooms WHERE id = v_tenant.room_id FOR UPDATE;
    ELSE
      SELECT id, capacity, occupied, status INTO v_room FROM public.rooms WHERE hostel_id = p_hostel_id AND room_number = v_tenant.room_number FOR UPDATE;
    END IF;

    IF v_room.id IS NOT NULL THEN
      v_new_occupied := GREATEST(0, COALESCE(v_room.occupied, 0) - 1);
      v_new_status := CASE
        WHEN v_room.status = 'maintenance' THEN 'maintenance'
        WHEN v_new_occupied >= v_room.capacity THEN 'occupied'
        ELSE 'available'
      END;
      UPDATE public.rooms SET occupied = v_new_occupied, status = v_new_status WHERE id = v_room.id;
    END IF;
  END IF;

  IF v_tenant.status <> 'left' AND COALESCE(p_refund_amount, 0) > 0 THEN
    INSERT INTO public.payments (
      hostel_id, tenant_id, tenant_name, room_number, amount, method, type, notes, date
    ) VALUES (
      p_hostel_id,
      v_tenant.id,
      v_tenant.name,
      v_tenant.room_number,
      ROUND(p_refund_amount::numeric, 2),
      COALESCE(NULLIF(p_refund_method, ''), 'UPI'),
      'Advance Refund',
      COALESCE(NULLIF(p_advance_notes, ''), 'Advance refund on vacating Room ' || v_tenant.room_number),
      COALESCE(p_return_date, CURRENT_DATE)
    )
    RETURNING * INTO v_refund_pay;
  END IF;

  RETURN jsonb_build_object(
    'tenant', to_jsonb(v_updated),
    'refundPayment', CASE WHEN v_refund_pay.id IS NOT NULL THEN to_jsonb(v_refund_pay) ELSE NULL END
  );
END;
$$;

-- 6. Tighten Supabase RLS (Defence-in-depth: block anon direct table access; backend uses service_role)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_retry_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hostels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hostel_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public full access hostels" ON public.hostels;
DROP POLICY IF EXISTS "Public full access rooms" ON public.rooms;
DROP POLICY IF EXISTS "Public full access tenants" ON public.tenants;
DROP POLICY IF EXISTS "Public full access payments" ON public.payments;
DROP POLICY IF EXISTS "Public full access expenses" ON public.expenses;
DROP POLICY IF EXISTS "Public full access users" ON public.users;
DROP POLICY IF EXISTS "Public full access hostel_staff" ON public.hostel_staff;
DROP POLICY IF EXISTS "Public full access notifications" ON public.notifications;
