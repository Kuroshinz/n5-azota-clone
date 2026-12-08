ALTER TABLE public.account_recovery_codes
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;
