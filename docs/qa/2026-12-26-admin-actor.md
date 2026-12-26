# P0: Bound administrative actions / exports to the displayed administrator
All admin route reads and writes now reject a different verified user when the
browser supplies its expected actor. Existing permission and revision checks
remain in force; explicit legacy API clients remain compatible. The admin
workspace closes on a confirmed identity mismatch and discards further in-flight
responses; CSV and Owner recovery downloads recheck the current account before
export. This is not automatic cross-tab sign-out: already rendered data remains
until a verification/read detects mismatch.
No schema/configuration, credentials or production data touched. QA gate pending;
two synthetic Owners exercise rejected cross-account create, recovery, reads and
export plus permitted current-account operations at both viewports.
