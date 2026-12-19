-- PROTOTYPE ONLY. Do not apply this file to production. No app migration.
CREATE TABLE qa_classrooms (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE qa_class_members (
  classroom_id text NOT NULL REFERENCES qa_classrooms(id) ON DELETE RESTRICT,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (classroom_id, user_id)
);
CREATE TABLE qa_assignments (
  id text PRIMARY KEY,
  classroom_id text NOT NULL REFERENCES qa_classrooms(id) ON DELETE RESTRICT,
  exam_id text NOT NULL REFERENCES exams(id) ON DELETE RESTRICT,
  title text NOT NULL,
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array'),
  result_policy text NOT NULL CHECK (result_policy IN ('hidden','score_only','score_and_answers')),
  version text NOT NULL CHECK (version ~ '^[a-f0-9]{64}$'),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 300),
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL CHECK (closes_at > opens_at)
);
-- Append-only cancellation marker, separate from the immutable paper snapshot.
CREATE TABLE qa_assignment_cancellations (
  assignment_id text PRIMARY KEY REFERENCES qa_assignments(id) ON DELETE RESTRICT,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE qa_assignment_roster (
  assignment_id text NOT NULL REFERENCES qa_assignments(id) ON DELETE RESTRICT,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  PRIMARY KEY (assignment_id,user_id)
);
-- One-way per-student access revocation; preserve the roster, attempts and grades.
CREATE TABLE qa_assignment_revocations (
  assignment_id text NOT NULL,
  user_id text NOT NULL,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (assignment_id,user_id),
  FOREIGN KEY (assignment_id,user_id) REFERENCES qa_assignment_roster(assignment_id,user_id) ON DELETE RESTRICT
);
CREATE TABLE qa_assignment_attempts (
  id text PRIMARY KEY,
  assignment_id text NOT NULL,
  user_id text NOT NULL,
  started_at timestamptz NOT NULL,
  deadline timestamptz NOT NULL CHECK (deadline > started_at),
  submitted_at timestamptz,
  answers jsonb,
  score double precision,
  total_score double precision,
  UNIQUE (assignment_id,user_id),
  FOREIGN KEY (assignment_id,user_id) REFERENCES qa_assignment_roster(assignment_id,user_id) ON DELETE RESTRICT,
  CHECK ((submitted_at IS NULL AND answers IS NULL AND score IS NULL AND total_score IS NULL) OR
         (submitted_at IS NOT NULL AND answers IS NOT NULL AND score IS NOT NULL AND total_score IS NOT NULL))
);
-- Makeup window for a rostered student who has never started this assignment.
CREATE TABLE qa_makeup_grants (
  assignment_id text NOT NULL,
  user_id text NOT NULL,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 120),
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL CHECK (closes_at > opens_at),
  PRIMARY KEY (assignment_id,user_id),
  FOREIGN KEY (assignment_id,user_id) REFERENCES qa_assignment_roster(assignment_id,user_id) ON DELETE RESTRICT
);
-- One explicit teacher-granted extension per existing attempt, append-only.
CREATE TABLE qa_attempt_extensions (
  attempt_id text PRIMARY KEY REFERENCES qa_assignment_attempts(id) ON DELETE RESTRICT,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 120),
  granted_at timestamptz NOT NULL,
  original_deadline timestamptz NOT NULL,
  deadline timestamptz NOT NULL CHECK (deadline > original_deadline AND deadline > granted_at)
);
-- Snapshot immutability at database level; eventual cancellation should be a
-- separate state record, not an update of the assigned exam content.
CREATE FUNCTION qa_reject_assignment_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Assigned exam snapshot is immutable';
END;
$$;
CREATE TRIGGER qa_assignment_immutable BEFORE UPDATE OR DELETE ON qa_assignments
  FOR EACH ROW EXECUTE FUNCTION qa_reject_assignment_mutation();

CREATE TRIGGER qa_cancellation_immutable BEFORE UPDATE OR DELETE ON qa_assignment_cancellations
  FOR EACH ROW EXECUTE FUNCTION qa_reject_assignment_mutation();
CREATE TRIGGER qa_extension_immutable BEFORE UPDATE OR DELETE ON qa_attempt_extensions
  FOR EACH ROW EXECUTE FUNCTION qa_reject_assignment_mutation();
CREATE TRIGGER qa_makeup_immutable BEFORE UPDATE OR DELETE ON qa_makeup_grants
  FOR EACH ROW EXECUTE FUNCTION qa_reject_assignment_mutation();

CREATE TRIGGER qa_revocation_immutable BEFORE UPDATE OR DELETE ON qa_assignment_revocations
  FOR EACH ROW EXECUTE FUNCTION qa_reject_assignment_mutation();
