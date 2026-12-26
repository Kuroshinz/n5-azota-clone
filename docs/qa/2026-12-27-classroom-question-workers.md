# Classroom QA synchronization — question source workers
Main 1278b2c2 (642 Vitest + 166 browser cases, Vercel successful). Prior classroom 3b6e82ec passed both gates, schema remains isolated. Sync the three question parser worker candidates 824450a2, cfab45d3, 4b81dd1c. Run classroom-specific and full core gates independently against disposable PostgreSQL, never production.
