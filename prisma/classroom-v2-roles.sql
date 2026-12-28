-- Add account-level roles without modifying existing classroom records.
BEGIN;
CREATE TABLE IF NOT EXISTS public.zenox_classroom_profiles (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('teacher','student')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.zenox_classroom_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zenox_classroom_profiles FROM PUBLIC, anon, authenticated;
-- Existing users with exactly one established role retain that role.
WITH teachers AS (SELECT DISTINCT owner_id AS id FROM public.zenox_classrooms),
students AS (
  SELECT user_id AS id FROM public.zenox_class_members
  UNION SELECT user_id FROM public.zenox_class_join_requests
  UNION SELECT user_id FROM public.zenox_assignment_roster
)
INSERT INTO public.zenox_classroom_profiles(user_id,role)
SELECT COALESCE(t.id,s.id), CASE WHEN t.id IS NOT NULL THEN 'teacher' ELSE 'student' END
FROM teachers t FULL JOIN students s ON t.id=s.id
WHERE t.id IS NULL OR s.id IS NULL
ON CONFLICT(user_id) DO NOTHING;
COMMIT;
