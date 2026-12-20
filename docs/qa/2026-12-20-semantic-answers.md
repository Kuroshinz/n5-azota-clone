# P0 — Answer semantics under the grading lock (QA only)

Base `5f0a64f`. Existing payload validation verifies syntax but previously accepted an answer ID not in the paper, a true/false object for a multiple-choice question, a string for true/false, or an unknown option, then persisted an apparently valid grade. New grading validates IDs and value types against the exact locked question set, after access/version/time checks and prior idempotent submission lookup. Preview uses the same validation; no schema or historical grade changes.

- Legitimate blank, partial true/false, normalized (trim/uppercase) multiple-choice, and incorrect free-text short answers are still accepted. Malformed semantic data returns 400 `INVALID_SUBMISSION_PAYLOAD`; client retains and exports draft. Retry of a previously confirmed attempt remains idempotent; no grade recalculation.
- Unit/API regression on 3 question types, preview, no grade on rejected payload, valid partial and normalized result, repeated accepted attempt. Browser test intercepts only the synthetic submission to add an unknown question ID, confirms 400, no database record, exported draft unchanged, reload and retry yields exactly one result. Desktop/mobile plus all existing regression scripts.
- Gate: full TypeScript/Vitest/build, 13 PostgreSQL opt-ins and 15 Chromium scripts, isolated PostgreSQL localhost. QA-only workflow; promote tested source only if everything passes and verified latest main.

Local clean worktree TypeScript, 277/277 non-DB Vitest and production build passed. Main advanced to verified identity gate `2478fae`; merge latest main and rerun full integrated gate including both new browser tests (16 scripts × 2 viewport). Do not deploy from standalone earlier gate.

Integrated gate: [50582546915](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50582546915), tested commit `1b28744`, passed TypeScript, production build, 278 non-DB + 13 disposable PostgreSQL tests and 32/32 browser viewport checks (desktop 1280×800 and mobile 390×844). Source-only promotion excludes the QA workflow; no production database access, schema or configuration changes.
