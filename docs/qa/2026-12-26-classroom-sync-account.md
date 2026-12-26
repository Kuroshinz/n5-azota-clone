# Classroom QA — synchronize verified dashboard and grade export
- Previous combined QA dbda22d passed core 51904950771 (498 normal Vitest + 81 PostgreSQL; 110 desktop/mobile flows) and classroom 51904950683 (498 normal + 36 classroom PostgreSQL; 4 desktop/mobile flows).
- Main 0b32152 includes current gradebook CSV checks (336fbcd) and account/dashboard/admin session retries. Account gate 51906126992 passed 481 normal + 81 PostgreSQL, build, TypeScript and 114 desktop/mobile flows; Vercel reported success.
- This sync adds the verified runtime/files and the two new core browser regressions. Existing class-only dependency guards, immutable assignments, consent and draft protections remain intact.
- Pending BOTH fresh local disposable class and core gates. Classroom remains QA-only; no production schema/config/secret change or activation. Local QR and share-current-actor changes are tracked in separate QA branches, not yet presumed verified.
