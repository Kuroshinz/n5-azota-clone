-- Additive Classroom schema migration. Apply once after backup and isolated rehearsal.
-- No existing users, exams or submissions are changed.
BEGIN;
SET LOCAL search_path TO public, pg_catalog;
CREATE TABLE zenox_classrooms (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  -- Rotatable invitation is separate from the durable classroom ID. NULL closes new requests.
  join_code text UNIQUE CHECK (join_code IS NULL OR (join_code <> id AND join_code ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE zenox_class_members (
  classroom_id text NOT NULL REFERENCES zenox_classrooms(id) ON DELETE RESTRICT,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (classroom_id, user_id)
);
-- Explicit learner opt-in followed by owner approval; Classroom schema.
CREATE TABLE zenox_class_join_requests (
  id text PRIMARY KEY,
  classroom_id text NOT NULL REFERENCES zenox_classrooms(id) ON DELETE RESTRICT,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_at timestamptz,
  decided_by text REFERENCES users(id) ON DELETE RESTRICT,
  CHECK ((status='pending' AND decided_at IS NULL AND decided_by IS NULL) OR
         (status<>'pending' AND decided_at IS NOT NULL AND decided_by IS NOT NULL))
);
CREATE UNIQUE INDEX zenox_join_one_pending ON zenox_class_join_requests(classroom_id,user_id) WHERE status='pending';
CREATE INDEX zenox_join_owner_pending ON zenox_class_join_requests(classroom_id,status);
CREATE INDEX zenox_join_student_history ON zenox_class_join_requests(user_id,created_at DESC);
CREATE FUNCTION zenox_join_request_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Join request history retained'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'pending' THEN RAISE EXCEPTION 'Join request must begin pending'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.status<>'pending' OR NEW.status='pending' OR
     (NEW.id,NEW.classroom_id,NEW.user_id,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.classroom_id,OLD.user_id,OLD.created_at)
     THEN RAISE EXCEPTION 'Join request transition invalid'; END IF;
  IF (NEW.status='withdrawn' AND NEW.decided_by<>OLD.user_id) OR
     (NEW.status IN ('approved','rejected') AND NOT EXISTS(SELECT 1 FROM zenox_classrooms c WHERE c.id=OLD.classroom_id AND c.owner_id=NEW.decided_by))
     THEN RAISE EXCEPTION 'Join request actor invalid'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER zenox_join_transition BEFORE INSERT OR UPDATE OR DELETE ON zenox_class_join_requests
  FOR EACH ROW EXECUTE FUNCTION zenox_join_request_transition();
CREATE TABLE zenox_assignments (
  id text PRIMARY KEY,
  classroom_id text NOT NULL REFERENCES zenox_classrooms(id) ON DELETE RESTRICT,
  exam_id text NOT NULL REFERENCES exams(id) ON DELETE RESTRICT,
  title text NOT NULL,
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array'),
  result_policy text NOT NULL CHECK (result_policy IN ('hidden','score_only','score_and_answers')),
  version text NOT NULL CHECK (version ~ '^[a-f0-9]{64}$'),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 300),
  attempt_limit integer DEFAULT 1 CHECK (attempt_limit IS NULL OR attempt_limit BETWEEN 1 AND 100),
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL CHECK (closes_at > opens_at)
);
-- Append-only cancellation marker, separate from the immutable paper snapshot.
CREATE TABLE zenox_assignment_cancellations (
  assignment_id text PRIMARY KEY REFERENCES zenox_assignments(id) ON DELETE RESTRICT,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE zenox_assignment_roster (
  assignment_id text NOT NULL REFERENCES zenox_assignments(id) ON DELETE RESTRICT,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  PRIMARY KEY (assignment_id,user_id)
);
-- Snapshot roster sealing audit, set once in assignment creation transaction.
CREATE TABLE zenox_assignment_roster_seals (
  assignment_id text PRIMARY KEY REFERENCES zenox_assignments(id) ON DELETE RESTRICT,
  creation_txid bigint NOT NULL DEFAULT txid_current(),
  sealed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- One-way per-student access revocation; preserve roster, attempts and grades.
CREATE TABLE zenox_assignment_revocations (
  assignment_id text NOT NULL,
  user_id text NOT NULL,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (assignment_id,user_id),
  FOREIGN KEY (assignment_id,user_id) REFERENCES zenox_assignment_roster(assignment_id,user_id) ON DELETE RESTRICT
);
CREATE TABLE zenox_assignment_attempts (
  id text PRIMARY KEY,
  assignment_id text NOT NULL,
  user_id text NOT NULL,
  started_at timestamptz NOT NULL,
  deadline timestamptz NOT NULL CHECK (deadline > started_at),
  submitted_at timestamptz,
  answers jsonb,
  score double precision,
  total_score double precision,
  attempt_no integer NOT NULL DEFAULT 1 CHECK (attempt_no>=1),
  UNIQUE (assignment_id,user_id,attempt_no),
  FOREIGN KEY (assignment_id,user_id) REFERENCES zenox_assignment_roster(assignment_id,user_id) ON DELETE RESTRICT,
  CHECK ((submitted_at IS NULL AND answers IS NULL AND score IS NULL AND total_score IS NULL) OR
         (submitted_at IS NOT NULL AND answers IS NOT NULL AND score IS NOT NULL AND total_score IS NOT NULL)),
  CHECK (submitted_at IS NULL OR (score>=0 AND total_score>=0 AND score<=total_score AND total_score<'Infinity'::double precision))
);
-- Makeup window for a rostered student who has never started this assignment.
CREATE TABLE zenox_makeup_grants (
  assignment_id text NOT NULL,
  user_id text NOT NULL,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 120),
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL CHECK (closes_at > opens_at),
  PRIMARY KEY (assignment_id,user_id),
  FOREIGN KEY (assignment_id,user_id) REFERENCES zenox_assignment_roster(assignment_id,user_id) ON DELETE RESTRICT
);
-- One explicit teacher-granted extension per existing attempt, append-only.
CREATE TABLE zenox_attempt_extensions (
  attempt_id text PRIMARY KEY REFERENCES zenox_assignment_attempts(id) ON DELETE RESTRICT,
  actor_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 120),
  granted_at timestamptz NOT NULL,
  original_deadline timestamptz NOT NULL,
  deadline timestamptz NOT NULL CHECK (deadline > original_deadline AND deadline > granted_at)
);
-- Snapshot immutability at database level; eventual cancellation should be a
-- separate state record, not an update of the assigned exam content.
CREATE FUNCTION zenox_reject_assignment_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Assigned exam snapshot is immutable';
END;
$$;
CREATE TRIGGER zenox_assignment_immutable BEFORE UPDATE OR DELETE ON zenox_assignments
  FOR EACH ROW EXECUTE FUNCTION zenox_reject_assignment_mutation();

CREATE TRIGGER zenox_cancellation_immutable BEFORE UPDATE OR DELETE ON zenox_assignment_cancellations
  FOR EACH ROW EXECUTE FUNCTION zenox_reject_assignment_mutation();
CREATE TRIGGER zenox_extension_immutable BEFORE UPDATE OR DELETE ON zenox_attempt_extensions
  FOR EACH ROW EXECUTE FUNCTION zenox_reject_assignment_mutation();
CREATE TRIGGER zenox_makeup_immutable BEFORE UPDATE OR DELETE ON zenox_makeup_grants
  FOR EACH ROW EXECUTE FUNCTION zenox_reject_assignment_mutation();

CREATE TRIGGER zenox_revocation_immutable BEFORE UPDATE OR DELETE ON zenox_assignment_revocations
  FOR EACH ROW EXECUTE FUNCTION zenox_reject_assignment_mutation();

-- Seal the roster in the same transaction as the assignment snapshot. A deferred
-- check also rejects concurrent or later INSERTs that might otherwise race a seal.
CREATE FUNCTION zenox_require_roster_seal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_id text;
BEGIN
  IF TG_TABLE_NAME='zenox_assignments' THEN parent_id=NEW.id;
  ELSE parent_id=NEW.assignment_id; END IF;
  IF NOT EXISTS (SELECT 1 FROM zenox_assignment_roster_seals
    WHERE assignment_id=parent_id AND creation_txid=txid_current()) THEN
    RAISE EXCEPTION 'Assignment roster must be sealed in the creation transaction';
  END IF;
  RETURN NEW;
END;
$$;
CREATE CONSTRAINT TRIGGER zenox_assignment_needs_seal AFTER INSERT ON zenox_assignments
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION zenox_require_roster_seal();
CREATE CONSTRAINT TRIGGER zenox_roster_insert_needs_seal AFTER INSERT ON zenox_assignment_roster
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION zenox_require_roster_seal();
CREATE TRIGGER zenox_roster_immutable BEFORE UPDATE OR DELETE ON zenox_assignment_roster
  FOR EACH ROW EXECUTE FUNCTION zenox_reject_assignment_mutation();
CREATE TRIGGER zenox_roster_seal_immutable BEFORE UPDATE OR DELETE ON zenox_assignment_roster_seals
  FOR EACH ROW EXECUTE FUNCTION zenox_reject_assignment_mutation();

CREATE FUNCTION zenox_protect_attempt_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Assignment attempt cannot be deleted'; END IF;
  IF OLD.submitted_at IS NOT NULL OR NEW.submitted_at IS NULL OR
    NEW.id IS DISTINCT FROM OLD.id OR NEW.assignment_id IS DISTINCT FROM OLD.assignment_id OR
    NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.attempt_no IS DISTINCT FROM OLD.attempt_no OR NEW.started_at IS DISTINCT FROM OLD.started_at OR
    NEW.deadline IS DISTINCT FROM OLD.deadline THEN
    RAISE EXCEPTION 'Attempt identity, original timing and submitted grade are immutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER zenox_attempt_immutable BEFORE UPDATE OR DELETE ON zenox_assignment_attempts
  FOR EACH ROW EXECUTE FUNCTION zenox_protect_attempt_mutation();

CREATE INDEX zenox_class_owner_idx ON zenox_classrooms(owner_id);
CREATE INDEX zenox_class_member_user_idx ON zenox_class_members(user_id);
CREATE INDEX zenox_assignment_exam_idx ON zenox_assignments(exam_id);
CREATE INDEX zenox_assignment_class_idx ON zenox_assignments(classroom_id,opens_at DESC);
CREATE INDEX zenox_assignment_roster_user_idx ON zenox_assignment_roster(user_id);
CREATE TABLE zenox_classroom_schema_v1 (version integer PRIMARY KEY CHECK(version=1),applied_at timestamptz NOT NULL DEFAULT clock_timestamp());
-- Server-only tables: no client-facing row policies. The database owner
-- or a verified dedicated server role accesses them through the app API.
ALTER TABLE zenox_classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_class_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_assignment_cancellations ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_assignment_roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_assignment_roster_seals ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_assignment_revocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_assignment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_makeup_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_attempt_extensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE zenox_classroom_schema_v1 ENABLE ROW LEVEL SECURITY;
INSERT INTO zenox_classroom_schema_v1(version) VALUES(1);
REVOKE ALL ON TABLE zenox_classrooms, zenox_class_members, zenox_class_join_requests, zenox_assignments, zenox_assignment_cancellations, zenox_assignment_roster, zenox_assignment_roster_seals, zenox_assignment_revocations, zenox_assignment_attempts, zenox_makeup_grants, zenox_attempt_extensions, zenox_classroom_schema_v1 FROM PUBLIC;
-- Supabase client roles must not read or mutate classroom records directly.
DO $$ DECLARE client_role text; BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=client_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE zenox_classrooms, zenox_class_members, zenox_class_join_requests, zenox_assignments, zenox_assignment_cancellations, zenox_assignment_roster, zenox_assignment_roster_seals, zenox_assignment_revocations, zenox_assignment_attempts, zenox_makeup_grants, zenox_attempt_extensions, zenox_classroom_schema_v1 FROM %I',client_role);
    END IF;
  END LOOP;
END $$;
COMMIT;
