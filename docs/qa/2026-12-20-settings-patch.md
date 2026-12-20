# P0 — Partial settings must not expose hidden results

Base `3892b47`. A PUT settings object previously replaced all settings, so a partial shuffle/time update silently reset result publication to default score_and_answers and cleared unspecified time bounds. Merge with verified existing settings and validate the complete effective schedule. Preserve existing values unless explicitly changed. Teacher modal sends empty string when clearing a bound, not omitted JSON. Validate known flags/result enum/PIN/violation threshold before writes; validate raw import duration; existing publish with edit revision also preserves omitted settings. Existing row revision lock remains the concurrency boundary. No changes to historical grade, schema or DB configuration, no production DB access.

Local TypeScript + targeted settings/revision/schedule 11 tests pass. Disposable DB desktop/mobile regression creates actual hidden graded result, patches unrelated settings and rejects invalid inputs without revision change, verifies prior result still hidden, clears one bound in teacher modal, confirms other bound and hidden policy retained and grade unchanged. Full workflow required; no QA workflow in production.

Main advanced to the verified public draft boundary `bb5d196`; merged it and rerun the full gate including new draft-storage script as well as settings patch (19 scripts × desktop/mobile). Do not promote standalone earlier gate.

Standalone run 50587914112 passed new settings checks on both viewports, TypeScript, full Vitest/build and PG, but a subsequent regression reused the same fake phones in the shared disposable service. Reserve separate fixture prefixes 09690/09699 and rerun the entire integrated gate; no main promotion based on partial success.
