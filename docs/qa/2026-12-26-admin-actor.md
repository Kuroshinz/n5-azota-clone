# P0: Bound administrative actions / exports to the displayed administrator
All admin route reads and writes now reject a different verified user when the
browser supplies its expected actor. Existing permission and revision checks
remain in force; explicit legacy API clients remain compatible. The admin
workspace closes on a confirmed identity mismatch and discards further in-flight
responses; CSV and Owner recovery downloads recheck the current account before
export. This is not automatic cross-tab sign-out: already rendered data remains
until a verification/read detects mismatch.
No schema/configuration, credentials or production data touched. QA gate passed;
two synthetic Owners exercise rejected cross-account create, recovery, reads and
export plus permitted current-account operations at both viewports.

Exact QA 8b92f07ddf5c15ef6021f13a09fd42c9e27c0f65 run 51873000873:
TypeScript/build, 479 regular + 81 disposable PostgreSQL Vitest, 98 localhost
desktop/mobile browser flows all passed. Prior exam runtime 10c69c9 deployed
successfully to Vercel. Combined tested runtime source unchanged; excludes
QA workflow, updates notes only. Classroom sync bcd0ea2 QA remains separate,
gates 51873545519 and 51873545533 pending, no activation.
