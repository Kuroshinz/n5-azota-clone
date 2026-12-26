# P0: preserve official submission receipt after navigation/reload
Base production tree: 27e2e327d60774e87c944ecc1bc4ee56e17c68c3.

- Direct successful official submission first stores only signed attempt proof and official submission ID, scoped to hashed exam/identity/retry in sessionStorage. Clears the answer draft only after verified storage of that receipt, and only if the exact draft is unchanged.
- Reload or return to lobby: use the existing authenticated read-only recovery endpoint, verify official ID matches, preserve result visibility, block accidental restart for the same identity in the same tab; deliberate retake opens a separate tab.
- Missing/corrupt/occupied storage is not overwritten. Existing pending and divergent answer drafts retain their original recovery behavior.
- No DB/schema/config changes, no production credentials or data. Storage is same-tab only; closing tab or clearing site data may lose guest recovery proof. Browser storage unavailable is still a limitation.
- Acceptance: TypeScript, full Vitest and production build, disposable PG tests, desktop 1280 and mobile 390 localhost browser suite including reload, wrong identity, exact official ID, no duplicate attempt/submission, hidden results, and no horizontal overflow. Branch-only workflow; do not promote until the exact runtime tree passes.
