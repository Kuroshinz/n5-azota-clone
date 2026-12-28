BEGIN;
CREATE TABLE IF NOT EXISTS public.zenox_exam_papers (
  id text PRIMARY KEY,
  "examId" text NOT NULL,
  title text NOT NULL,
  "durationMinutes" integer NOT NULL,
  "questionsJson" text NOT NULL,
  CONSTRAINT "zenox_exam_papers_examId_fkey" FOREIGN KEY ("examId") REFERENCES public.exams(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "zenox_exam_papers_examId_idx" ON public.zenox_exam_papers("examId");
ALTER TABLE public.submissions ADD COLUMN IF NOT EXISTS "paperId" text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='submissions_paperId_fkey' AND conrelid='public.submissions'::regclass) THEN
    ALTER TABLE public.submissions ADD CONSTRAINT "submissions_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES public.zenox_exam_papers(id) ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "submissions_paperId_idx" ON public.submissions("paperId");
ALTER TABLE public.zenox_exam_papers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zenox_exam_papers FROM PUBLIC, anon, authenticated;
-- Classroom assignment snapshots remain immutable, independent of the source.
-- Require a live owned source at assignment creation, but allow deletion later.
CREATE OR REPLACE FUNCTION public.zenox_assignment_source_check() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.exams e JOIN public.zenox_classrooms c ON c.id=NEW.classroom_id AND c.owner_id=e."authorId" WHERE e.id=NEW.exam_id FOR KEY SHARE OF e)
    THEN RAISE EXCEPTION 'Classroom assignment requires an existing owned source exam'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER zenox_assignment_source_guard BEFORE INSERT ON public.zenox_assignments
FOR EACH ROW EXECUTE FUNCTION public.zenox_assignment_source_check();
ALTER TABLE public.zenox_assignments DROP CONSTRAINT IF EXISTS zenox_assignments_exam_id_fkey;
COMMIT;
