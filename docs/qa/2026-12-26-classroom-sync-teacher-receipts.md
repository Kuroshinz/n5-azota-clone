# Classroom integration sync: teacher receipts

Classroom QA 303186f passed class/core isolated runs 51950661027 and 51950661074 (the latter includes 130 desktop/mobile localhost cases). Sync the exact teacher clone and publication recovery source promoted in main b75cd6c after 582 tests and 134 browser cases. Re-run core and classroom suites on disposable PostgreSQL, including new receipt tests. Classroom schema remains an unapproved proposal; no production merge or database change.
