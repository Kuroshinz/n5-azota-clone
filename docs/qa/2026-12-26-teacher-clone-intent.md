# P0 teacher clone confirmation (26 Dec 2026)

- Build on monotonic clock QA. Preserve existing private clone, source revision lock, grading/keys, PIN policy, zero submissions and account checks.
- A frozen teacher request UUID, actor and source revision survive same-tab reload in sessionStorage. A ref blocks synchronous double clicks; an unclear response offers retry of the same request, not a fresh copy.
- Deterministic destination ID, source row lock and current permissions serialize concurrent identical requests. Return a prior destination owned by the same actor, without rewriting it (including subsequent edits). Deliberate new request yields a distinct private copy. Existing callers without request UUID retain previous behavior.
- No change to database schema/config or secrets. No production read/write for tests. Limit: same-tab storage only, no tombstone for intentionally deleted copies; a changed/deleted source refuses the old revision and prompts a list check. Account mismatch also refuses. Invalid/unavailable session storage blocks new clones until safe recovery.
- Gate: TypeScript, all Vitest, production build, local PostgreSQL regression and Chromium desktop/mobile, including lost clone response, double click and concurrent retry. Do not integrate until green. Classroom remains QA-only pending schema approval.
