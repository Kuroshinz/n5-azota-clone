# Classroom release readiness — QA only (20/12/2026)

Baseline: `2a581bd` (main `d034a7e`). The disposable-local gate for roster seal, immutable attempts, lifecycle actions and CSV passed 19/19 SQL/API tests and desktop/mobile in that batch. This checklist is a proposal, not an approved production migration or a claim of production readiness. Never execute `qa/classroom/schema.sql` in production. No DB access/configuration or secret changes were made for this review.

## P0 integration gaps found from the current source

| Area | Present behavior | Acceptance before production |
|---|---|---|
| Exam/account deletion | Main `examDeletion.ts` and `accountDeletion.ts` count only existing `exams`/`submissions`; QA class FKs restrict deletion, but main does not map those class dependencies to a clear conflict. | Under consistent row locks, block deletion with explicit 409 for a retained class, offered assignment, roster/member/actor or attempt. Batch operations are all-or-none; direct FKs remain a last defense. Concurrent assign/delete and enroll/delete cannot orphan anything. Do not delete or anonymize existing records automatically. |
| Gradebook and reports | Classroom attempts have their own table; main history, admin totals, exports and leaderboard do not include them. | Keep public exam and class assignments distinct; use explicit source type + assignment ID + version. Reconcile real zero vs missing, hidden publication for student, owner-only detail/CSV, never inflate public leaderboard with assignment or preview grades. Test historical main results unchanged. |
| Membership privacy | Exact registered phone lookup directly enrolls into owner class; no invitation/consent or role separation beyond current ownership. | Define approved student invitation/consent policy and limits before exposing real phone lookups; prevent account enumeration, membership disclosure, or cross-class access; rate limit and audit. Do not assign new platform-wide role without approval. |
| Assignment parity | Snapshot freezes questions, duration, result policy and roster; score_and_answers review now proven on QA from frozen snapshot; audio/shuffle/proctor features are not full classroom parity. | Explicit product contract for each supported question type, result-policy option, shuffle/accessibility/audio/proctor setting. Reject unsupported combinations before assignment or make the omission clear. No silent score/key reconstruction. |
| Durable answers | Drafts on same device storage, one durable attempt/server deadline. Offline device loss cannot be recovered automatically. | Decide server-side draft persistence separately; preserve one attempt and version, no auto-overwrite. Validate expired, cancellation, revoked, reconnect and retry paths. QA already protects unreadable/uncertain drafts and best-effort stale tabs; cross-device durable drafts still unresolved. |
| Scalability | Workspace returns owned/assigned data together and `ClassroomQA` creates/disconnects a Prisma client per request. | Bound/paginate reads, use approved shared connection lifecycle, add reviewed indexes for FK/lookup paths (owner, membership user, exam, roster user, assignment timeline), check EXPLAIN on synthetic multi-class dataset, not production. No config changes without permission. |
| Schema guards | Immutable row/roster triggers and append-only grants protect records in the prototype. | Audit privilege boundaries (no TRUNCATE/DDL/disable-trigger for app role), enforce all FK/snapshot constraints, validate direct insert/update/delete cases and concurrent transactions in dedicated QA only. Never use production as a test fixture. |

## Proposed staged delivery, all gates explicit

1. **QA only:** merge latest verified main and client safety patches after their gate; keep `/qa/classroom` and localhost guard. Adopt strict test DB guard from `qa/test-db-guard-20261220` only after its own test gate. P0 deletion response/locking, draft protection, immutable answer review and strict guard passed on QA; semantic answer and empty roster gate underway. Complete integration contract with synthetic data. Confirm app without classroom tables works unchanged (no query to missing table on main).
2. **Migration design review:** write additive, versioned SQL separate from QA DDL. No production `db push`, no `--accept-data-loss`, no destructive DDL, no new/altered secrets. Propose production table names and indexes; review schema/model consistency, FK lock ordering, target PostgreSQL capabilities, and permission model. Approval required before any real migration or config change.
3. **Disposable migration rehearsal:** synthetic existing users/exams/submissions (valid zero, hidden result, historical malformed telemetry/answers), apply candidate migration to local isolated copy. Verify pre/post row counts and content hashes, existing API/UI untouched; run migration twice or define deterministic already-applied behavior. Exercise class/roster/snapshot/attempt lifecycle, bulk operations, current public exams, 503 failures, mobile and desktop. Never copy production data for these tests.
4. **Approval checkpoint:** require explicit user approval of migration, role/consent policy, enrollment access, timing/grant policy and rollback. Until approved, do not enable feature, expose routes, or apply production DDL. Approved migration execution must be its own authorized activity with verified backups and restore rehearsal, not part of normal app deploy.
5. **Release strategy if approved:** separate additive schema readiness and application activation; old/new app compatibility tested. Rollback application feature to disabled/read-only access, preserve every stored assignment/attempt and official score; never drop tables/records to roll back. Actual rollback/restore needs user-approved plan.

## Gates to record each time

- TypeScript, complete Vitest, all local opt-in PostgreSQL and production build; CI can use clean local service containers if shell Chromium/PostgreSQL are missing. CI only fixture credentials, localhost database, no production access; record run SHA and detailed desktop/mobile result before promotion.
- Browser full teacher/learner/outsider flows, two viewport sizes, same attempt/version on reload/retry, frozen roster after membership changes, hidden grade, expiry, revoke, cancel, individual extension/makeup, immutable score, gradebook CSV integrity and 503 recovery. Include new deletion/concurrency and public exam regressions.
- Confirm production main and DB remain unchanged until approved. If any gate or local service unavailable, preserve only QA branches and report exact blockers. Do not merge this checklist branch to main.

## Sync 21/12/2026
Previous classroom branch 3ddd818: 33 classroom PostgreSQL + desktop/mobile, core 24 PostgreSQL + 60 browser flows, gates 50666497846/50666497934 green. This sync includes verified account creation and current exam actor authority; retains class dependency checks and adds both core regressions. Re-run both disposable-only gates before calling the combined QA branch green. Migration and activation remain unapproved; never deploy this branch to main.

Follow-up sync: main 8792220 (analytics snapshot QA d3b17ea passed 408 unit, 32 PG and 64 localhost browser flows; Vercel success, public login accessible). This main change requires another combined classroom gate. Prior sync 33aae70 runs 50691424729/50691424811 started; check their outcomes independently. Current branch remains QA-only, no production schema or activation.

### 2026-12-21: current credential on class mutations
- Linked verified core main e825e72 (profile/recovery current credential and owner export; gates 50702795310 and 50703042667 passed, latest 427 unit + 46 PostgreSQL and 68 desktop/mobile localhost flows). Earlier classroom baseline 8b010cf passed gates 50691787852/50691787846.
- All authenticated class mutation routes now carry the server-verified identity to the class transaction. Lock and check current credentials after relevant parent/attempt locks and after exam lock for a new assignment. Invite requests retain exclusive user lock for rate limiting. Reject stale credentials before class creation, consent, membership, assignment, cancellation, extension, start and grading; retries cannot disclose an old score after credential revocation. No schema/config change. Direct fixture service calls without request identity remain supported. Read-only class workspace/review/gradebook are not strengthened by this mutation change.
- New disposable PG route test races reset with create and grading; verifies no stale writes, fresh session same attempt saves once. New real browser desktop/mobile race denies stale create, fresh login creates exactly one class. Local TypeScript passed and unit suite 445 passed (77 opt-ins skipped); both full QA gates required on synchronized merge. Production classroom remains unapproved and disabled.

### 2026-12-21: consistent and authorized classroom read snapshots
- Prior class QA b77d318 passed disposable gates 50703892999/50703892834: 445 regular Vitest, 34 classroom and 46 core PG, 4 classroom and 68 core browser flows. This sync incorporates main e04b15f, verified gates 50709062786/50709516247 for manager reads and legacy PIN boundaries (453 core regular Vitest, 66 PG, 72 browser flows).
- Workspace, gradebook and published answer review now check the current authenticated credential and read one repeatable-read snapshot. No class, membership, exam or grade row locks are taken on reads; a concurrent reset that wins fails closed. The roster token derives from exactly the same snapshot of active members and class code; no source or roster write. Internal fixture calls remain supported.
- New disposable classroom PG tests race credential resets during workspace, gradebook and review, plus simultaneous join-code and roster changes during a read. Real localhost desktop/mobile browser checks the private workspace read refuses in-flight reset and fresh login restores data; prior full classroom UI suite retained. Unavailable data reports failure; the browser may still hold the preceding confirmed snapshot until refresh/re-login, and local draft storage is deliberately not deleted. Production schema/activation remains unapproved. Both gates pending for synchronized tree.

### 2026-12-21: hide unverified workspace and synchronize core
- Prior classroom tree 23215f4 passed 50729645583/50729645579 (471 regular, 36 class and 66 core PostgreSQL, 4 class and 72 core real desktop/mobile flows). Main now bd9a2ee (verified QA ac94f09, 536 total Vitest and 78 browser flows).
- On failed workspace confirmation, hide previous class/gradebook/review and disable actions until a fresh session reload succeeds. Keep local and in-memory attempt drafts untouched. If the user changes accounts, do not display old question/answer state or allow a different account to export it; same actor can recover after reload of data. Ignore stale overlapping refresh results. Real browser credential reset test verifies prior class data hidden and fresh login restores it on the same page.
- Classroom and core disposable gates required; this branch remains QA-only and must not be deployed to main. Schema/activation unauthorized.

### 2026-12-21: synchronize verified editor and lock actions while revalidating classroom
- Previous combined QA 17ff9a6 passed 50737694467/50737694377: 477 regular Vitest, 36 class and 77 core fixture PostgreSQL, 4 class and 78 core localhost flows. Main b4611d9 passed core QA 2d50422 (542 total Vitest and 82 real browser flows, Vercel success); synchronize current attempt/profile and editor actor safeguards.
- While an explicit workspace refresh is pending, disable class/assignment/draft actions and refuse form submissions in the handler, even if the old workspace is still displayed. A new verified actor clears the prior actor's unsent class name and join code; local attempts, answers and assignment intent stay actor-scoped. An unexpected account cannot silently inherit a prior UI action. Added desktop/mobile delayed refresh / switched cookie regression. Failed refresh still hides private data, preserving drafts.
- No production activation or DB changes. Both disposable QA gates required for this sync, migration and activation remain unapproved.

Gate 228e5bd / 50746395458 passed TypeScript, regular Vitest, build, class PG and switched-account credential UI steps. Broader class browser regression timed out downloading the duplicate receipt while its follow-up refresh was still pending: an intentional download guard was missing a matching disabled state on several rendering paths. Follow-up disables those controls until the refresh completes; preserves the guarded draft and explicit download, re-run both gates before considering the branch green.

### 2026-12-21: synchronize verified teacher workspace actions
- Exact prior classroom ad62920 passed disposable gates 50747001710 and 50747001574: 480 regular Vitest, 36 classroom and 80 core PostgreSQL, 4 classroom and 82 core desktop/mobile flows. Guarded receipt download regression resolved; delayed switched-cookie refresh disables actions.
- Main f419f0b integrates teacher workspace actor binding, clone revision checks, preserved drafts and mobile overflow fix (teacher gate 50746790599: 464 regular plus 80 PostgreSQL, 84 browser flows). Synchronize without changing class schema or production activation; both fresh gates required.

### 2026-12-21: synchronize verified atomic gradebook / dashboard
- Previous classroom e4972fa passed 50753518702/50753518790: 482 regular Vitest, 36 classroom and 80 core PostgreSQL, 4 classroom and 84 core real desktop/mobile flows.
- Main 88a8ddf, exact QA 683dcaf passed 50771796255 with 466 regular + 81 PostgreSQL = 547, production build, 86 desktop/mobile browser flows. Manager gradebook now returns authoritative exam and grade rows in one snapshot; wrong actor denied and personal dashboard guarded. Synchronize these runtime changes without altering classroom schema or activating classroom.
- Both disposable gates required before declaring this combined QA green; no production classroom changes authorized.

### 2026-12-21: synchronize verified print and result protection
- Previous classroom 13b4099 passed both gates 50773620502/50773620672: 484 regular + 36 classroom + 81 core PostgreSQL, 4 classroom and 86 core localhost flows. Class release remains unapproved.
- Main 0518b4b includes combined result, leaderboard, print and mixed answer sheet; exact QA 9cef969 passed 50773659308 (553 Vitest, production build, 90 desktop/mobile flows). Synchronized class branch remains QA-only, no schema or production configuration change. Both fresh gates required.

### 26/12/2026 — synchronize grant-time draft persistence and listening counts
Classroom pending receipt QA 27c0877: 512 regular + 81 core PG, 36 class PG,
124 core and 8 classroom desktop/mobile flows passed both disposable gates
51943267035/51943267042. Confirm the already-graded immutable sheet after the
deadline, refuse a missing/expired official grade, and retain the local draft.
Main 2515347 (core QA 6639fdf, gate 51943098463) includes completed listening
counts and initial lease/order persistence; 576 Vitest and 128 browser flows.
Synchronize the exact main runtime files and their localhost regressions.
No classroom production activation or DB/schema/secrets/config change.
Both combined disposable gates required on the synchronized tree.
