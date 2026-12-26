# Share actions: verify current actor and revision (QA)
- Before teacher list code/link/invite copying or opening QR, re-read the exam with the expected actor header and compare the persisted edit revision and share metadata. A failed check clears stale private list/share state and offers list retry.
- Revalidate inside the modal before copying; the creation modal retains the successful publish record but suppresses sharing if confirmation fails.
- No schema changes, storage writes, external QR requests or production database access. Previously exposed or already-copied links are not revocable by a UI check; this guards new copy actions, not the public student route.
- Gate: TypeScript, complete Vitest, build and all desktop/mobile synthetic localhost regression scripts in disposable CI; dedicated actor-switch, stale revision, successful retry and no submission-write checks.
- Status: QA branch only until all gates pass. Clipboard APIs may require transient activation; existing selectable manual fallback remains available on denial after a fresh check.

Gate 51911113207 (c7ac4db): SUCCESS — TypeScript, 491 + 81 Vitest, production build, 118 Chromium localhost desktop/mobile flows. Dedicated switched-actor list/modal and stale revision checks passed at 1280/390; verified retry copies current exam without submission writes. Runtime source/scripts/tests/public exactly match QA.
