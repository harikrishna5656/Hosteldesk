-- Make automated & manual Gmail rent reminders available on all plans (including Free),
-- governed only by the 1,000 free emails/day Nodemailer cap.
UPDATE public.plans
SET features = features || '["email_reminders"]'::jsonb
WHERE code = 'free'
  AND NOT (features @> '["email_reminders"]'::jsonb);
