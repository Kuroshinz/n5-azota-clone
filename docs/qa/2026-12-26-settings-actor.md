# P0: Settings account identity protection

The Settings screen is pinned to its displayed account; profile, password and
recovery writes and private recovery-state queries refuse a switched cookie
before accessing the other account. The recovery read uses verified transaction
authority. Recovery file download first checks the current account and code
availability; on mismatch the UI clears the displayed code. This does not
promise instant cross-tab logout or validate that an older displayed code
remains the latest one if it is replaced by another tab.
No database/schema/configuration change. Existing API clients without the actor
header retain compatibility. Local synthetic two-account regressions cover
desktop/mobile. Gate passed on exact QA source 51f419ee79be634d26983085670012de96279970.

Run 51865845527: TypeScript, production build, 475 regular Vitest + 81 disposable PostgreSQL tests and 94 Chromium desktop/mobile flows all passed. The preceding HttpOnly session batch was promoted at 02eacc4ed3bece286393fa6df3ee6daf5e6ea233 (Vercel success; public login rendered). The combined gate covers both batches. QA workflow excluded from runtime promotion. Classroom schema/activation remains untouched.
