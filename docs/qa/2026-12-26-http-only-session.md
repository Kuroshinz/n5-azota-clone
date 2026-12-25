# P0 browser session credential boundary

Base main 0518b4b (result/print gate 50773659308, 553 Vitest and 90 browser flows). Latest classroom QA 27910ae green on both 50775210991/50775211123; classroom production activation remains unauthorized.

- Login, register and password change issue server-owned HttpOnly, SameSite=Lax cookies; Secure on HTTPS, private no-store responses. First-party browser calls explicitly select cookie-only responses without a bearer token in JSON; previous API integrations without the opt-in keep their existing token response and bearer compatibility.
- AuthContext no longer mirrors tokens to document.cookie or localStorage. It removes only the known legacy azota_token localStorage key, not drafts or preferences. Successful server logout is required before navigating away; a failed response reports failure and is not falsely treated as revocation. A stale initial profile response cannot replace a newer confirmed login.
- Existing readable cookies are not rewritten during GET, which could race a newer login. They retain their existing expiry and become HttpOnly on the next login/password change. Cross-tab identity updates during a live exam require separate careful draft-preservation behavior; existing actor-bound action checks remain in force.
- API tests cover cookie-only vs legacy clients, rotation, HTTPS flags and logout; browser gate checks register/login/settings password change, legacy key cleanup, preserved draft/preference and failed/successful logout on desktop/mobile. No DB schema/configuration, secrets or production data changes. Full disposable localhost gate required before main.

QA exact source commit a1f57a7a6ee650a721a9780ce1e76659b3e9d7ea, run 51865481232: TypeScript + production build passed; 474 regular Vitest + 81 disposable PostgreSQL tests passed; 92 Chromium desktop/mobile flows passed. QA workflow excluded from runtime promotion. No production data or DB configuration touched.
