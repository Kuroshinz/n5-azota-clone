-- Add immutable assignment presentation flags; old assignments retain their order.
BEGIN;
ALTER TABLE public.zenox_assignments
 ADD COLUMN IF NOT EXISTS shuffle_questions boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS shuffle_options boolean NOT NULL DEFAULT false;
COMMIT;
