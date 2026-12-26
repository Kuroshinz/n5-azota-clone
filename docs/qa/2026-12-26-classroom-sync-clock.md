# Classroom sync with monotonic production clock

Classroom QA baseline e39441f passed both isolated runs 51949203820 (class) and 51949203831 (core) after frozen pending receipt + initial lease/audio sync. Apply the exact public countdown patch promoted as f71ff39 and add the same desktop/mobile delayed-response countdown regression. The class workflow continues with disposable PostgreSQL and isolated fixture data. This branch includes classroom schema proposals only; do not merge or apply to production without explicit schema approval. No production DB accesses or secret/config changes.
