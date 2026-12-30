CREATE TABLE public.zenox_bans (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  account_id text,
  ip inet,
  label text NOT NULL,
  phone_key text,
  email_key text,
  reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 300),
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by text,
  CHECK ((account_id IS NULL) <> (ip IS NULL)),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
ALTER TABLE public.zenox_bans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zenox_bans FROM PUBLIC, anon, authenticated;
CREATE INDEX zenox_ban_account ON public.zenox_bans(account_id,created_at DESC);
CREATE INDEX zenox_ban_ip ON public.zenox_bans(ip) WHERE revoked_at IS NULL;
