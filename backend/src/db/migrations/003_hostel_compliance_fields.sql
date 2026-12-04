-- ====================================================================
-- Add Compliance & Registration Fields to public.hostels
-- ====================================================================
ALTER TABLE public.hostels
  ADD COLUMN IF NOT EXISTS hostel_registration_number VARCHAR(100) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fssai_registration_number VARCHAR(100) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fssai_valid_upto DATE,
  ADD COLUMN IF NOT EXISTS gst_number VARCHAR(50) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fire_noc_number VARCHAR(100) NOT NULL DEFAULT '';
