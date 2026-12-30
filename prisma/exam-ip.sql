CREATE TABLE public.zenox_exam_ip_events (
  actor_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  event_kind text NOT NULL CHECK(event_kind IN ('exam_start','exam_submit','class_start','class_submit')),
  reference_id text NOT NULL,
  paper_id text,
  client_ip inet,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id,event_kind,reference_id)
);
ALTER TABLE public.zenox_exam_ip_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zenox_exam_ip_events FROM PUBLIC, anon, authenticated;
CREATE INDEX zenox_exam_ip_recent ON public.zenox_exam_ip_events (recorded_at DESC);
CREATE INDEX zenox_exam_ip_lookup ON public.zenox_exam_ip_events (client_ip, recorded_at DESC);
