# P0 result/leaderboard view actor and spreadsheet export

Base main f419f0b. Server-side credential-verified snapshots already enforce access; result/leaderboard client requests previously did not confirm the displayed account and leaderboard overlapping responses could leak an older view. Both now wait for auth resolution, bind the expected actor including explicit guest, abort obsolete requests, and hide results from an unconfirmed scope. Current server authority is authoritative; legacy clients without headers retain the existing contract. Retry with the same account restores the view. Exposed public guest links and policy visibility are unchanged.

Leaderboard CSV formerly manually quoted student names without spreadsheet formula neutralization. Reuse the tested CSV serializer, use Vietnamese time zone, and disable download during failed or pending verification. Browser fixtures verify real CSV with a synthetic formula-like name, switched cookies, no private response, and same-account recovery on desktop/mobile. API unit tests cover two valid actors, guest/account switching, and permitted guest/legacy reads.

No schema or production configuration/data changes. Previously confirmed browser state is not a continuously authenticated heartbeat; the scope is verified at each read and refresh. Full disposable gate required before main.

Combined QA 9cef969 / 50773659308 passed all 553 Vitest and 90 localhost flows against the latest gradebook baseline, including actual safe CSV and same-account recovery. Next P0 review: legacy client-readable session cookie/localStorage and cross-tab auth invalidation; migrate without changing secrets or DB and preserve attempt-draft identity.
