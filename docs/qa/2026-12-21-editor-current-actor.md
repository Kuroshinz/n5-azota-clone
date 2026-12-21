# P0: editor identity binding
- Browser editor PUT no longer sends a stale bearer token from localStorage; cookie authentication is authoritative for this UI.
- Editor GET and PUT carry an expected account header; server checks it against the actual verified account (GET inside the read snapshot). Even another administrator with independent authority cannot silently adopt an open draft. The expected ID is an assertion, never a credential.
- Editor renders and saves only when its loaded actor matches the React account. A lost/switched cookie yields 401/409, preserving unsaved fields while the original account can restore access and retry.
- Older API callers can omit the assertion and retain the existing server authorization/credential locks. No schema, config, production data, or secrets changed.
- Regression: route tests include missing/switched actor and matched write; real desktop/mobile QA checks cookie loss with stored token, independently authorized administrator switch, exact draft preservation and retry with original cookie.
- Scope: full editor route, not every teacher list action or global cross-tab session revalidation; legacy API bearer compatibility preserved. Gate pending; do not promote before all checks pass.

Verified exact QA 2d504223f22e5cf1ef1ef63ce9e15dfbf0387d15, Actions 50738210665/job 156567177796: TypeScript, 462 regular Vitest, 80 opt-in fixture PostgreSQL tests, production build, 82 real localhost desktop/mobile flows all passed. Both editor actor-switch and missing-cookie recovery tests passed at 1280x800 and 390x844. Promotion preserves earlier verified docs; source, tests and scripts exactly match the tested tree.
