# Gate handoff — 20/12/2026

Production main remains `d034a7e`; Vercel combined status success. No production DB or secrets/config accessed. Four P0 QA changes are a linear stack from main:

- `aa42faa` proctoring lifecycle/threshold and recovery.
- `f81867d` unreadable/expired draft protection and backup.
- `e71b697` public exam monotonic server clock.
- `a416d7d` strict Vitest DB preflight. Local TypeScript, 274 Vitest (13 opt-in skipped), production build passed, local HTTP 200 checks on prior batches. Local Chromium executable and PostgreSQL were absent, package fetch TLS/503, so **do not deploy main** based on those alone.

## CI fallback (no production deploy)

QA-only `qa/local-gate-20261220` contains exactly the runtime/test stack above plus one workflow file. Workflow is restricted to this branch; GitHub-hosted disposable PostgreSQL service with fixed loopback URL, fake fixture credentials, real browser desktop/mobile on localhost; no production credentials, no deploy step, no production DB connection. GitHub may automatically create Vercel preview on QA push; production main is not promoted.

1. [Run 50556040449](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50556040449) on `914a675`: TypeScript, full 274 Vitest and production build passed. 12/13 local Postgres tests passed; last failed because fresh DB did not yet have existing `account_recovery_codes` SQL table (not a runtime code failure). Browser skipped due to this gate failure. Do not mark gate green.
2. `0071681` updates only the CI fixture provisioning: create disposable `anon`/`authenticated` NOLOGIN roles and execute existing `prisma/recovery-codes.sql` and `prisma/owner-recovery-codes.sql` **only** against the guarded CI loopback DB. [Run 50556330845](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50556330845) queued at handoff. Await its final job logs, not just the Vercel preview. Fix any browser/regression blockers on QA and repeat full gate.

If full CI succeeds, check exact runtime source against tested tree (`git diff a416d7d 0071681` should only show the QA-only workflow), check new main/PRs, and integrate only code/test/docs stack by FF or safe merge without force, not the QA-only workflow. Record exact SHA, 13 PG tests, all browser scenarios and desktop/mobile results. Verify Vercel production and public HTTP endpoint after push. If run pending/failing, keep QA and do not merge.

Classroom readiness plan separately at `1162e1d` on `qa/classroom-release-readiness-20261220`, based on passing immutable roster QA `2a581bd`. No migration authorized; no classroom production deployment. Continue P0 integration/deletion and privacy design on disposable QA only.
