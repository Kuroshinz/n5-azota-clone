BEGIN;

CREATE TABLE IF NOT EXISTS public.account_recovery_codes (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  digest text NOT NULL CHECK (length(digest) = 64),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_recovery_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_recovery_codes FROM anon, authenticated;

COMMIT;
