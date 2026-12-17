-- ====================================================================
-- Phase 5 Proposed Performance Indexes (Review & approve before running)
-- Run manually in Supabase SQL Editor after review; NOT auto-executed.
-- ====================================================================

-- Speed up descending date feeds per hostel branch
CREATE INDEX IF NOT EXISTS idx_payments_hostel_date
  ON public.payments (hostel_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_expenses_hostel_date
  ON public.expenses (hostel_id, date DESC);

-- Speed up tenant due-cycle sweeps & hostel resident listings
CREATE INDEX IF NOT EXISTS idx_tenants_hostel_status_created
  ON public.tenants (hostel_id, status, created_at DESC);

-- Speed up auto rent-reminder cycle deduplication & daily quota count queries
CREATE INDEX IF NOT EXISTS idx_email_retry_queue_tenant_type_status
  ON public.email_retry_queue (tenant_id, type, status);

CREATE INDEX IF NOT EXISTS idx_email_retry_queue_status_created
  ON public.email_retry_queue (status, created_at DESC);

-- Speed up subscription lookups & billing invoice history
CREATE INDEX IF NOT EXISTS idx_subscriptions_owner_status
  ON public.subscriptions (owner_id, status);

CREATE INDEX IF NOT EXISTS idx_sub_invoices_owner_created
  ON public.subscription_invoices (owner_id, created_at DESC);
