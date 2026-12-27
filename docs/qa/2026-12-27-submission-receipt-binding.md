# P0 — correlate submission acknowledgements with the exact signed attempt

A well-formed but wrong submission ID in a successful response previously could
mark the active attempt finished and clear its local draft. Derive the expected
ID from the exact exam, candidate account (or guest), and attempt UUID, matching
the existing server algorithm. Require the response exam and explicit
idempotency flag for official submissions, and perform the same correlation on
receipt recovery. This is not authorization; server proof is still required.
On mismatch preserve answers, signed pending draft, retry and recovery, with no
navigation. Preview still uses its separate server response.

Unit parity for guest, authenticated, Unicode and mismatched identity. Real
localhost desktop/mobile inject a foreign but syntactically valid ID after a
real commit, then in a proof response, and recover the actual single grade
without deleting the pending sheet. No DB schema, secrets or production writes.
