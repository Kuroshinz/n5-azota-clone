# Persist granted attempt before rendering the first question (P0)

Previously the initial signed lease/order was first written by a passive
React effect after the active exam rendered. Store the lease, exact shuffled
order, empty/restored answers and navigation metadata at the confirmed start
boundary instead. Use the existing compare-and-write snapshot to protect
competing bytes during the request. If storage is unavailable the learner
still receives the same warning and can work/export/submit; the in-memory
pending-submission marker also remains authoritative without storage.

Acceptance: first write occurs before any question card renders, zero-answer
reload preserves attempt ID, deadline and order, correct grading exactly
once. Inject competing index during real lease request and check no write or
official submission. Full desktop/mobile disposable gate and no production
DB, schema, secrets or config change. Depends on audio-draft QA.
