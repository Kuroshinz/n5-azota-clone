# P0: confirmed single-submission deletion

Base: 950fcbf. Scope: admin/owner delete action; no schema, production data, credentials or configuration changes.
- List issues an opaque, domain-separated HMAC over the actual stored submission fields (including malformed historic answer and report bytes).
- Require a confirmed current revision for DELETE. Stale or missing confirmation fails closed; old tabs need to refresh. Recheck actor privileges and lock the row transactionally before comparing and deleting.
- Desktop/mobile dialog identifies submission, exam, and confirmed score; on conflict reload list without automatic retry.
- Preserve intentional authorized single deletion policy; no bulk deletion or automatic deletion, and no modification of sibling grades or learner access rules.
- Regression: API denial/stale/missing/malformed/current cases, PostgreSQL concurrent grade change and actor demotion, actual desktop/mobile production localhost UI with synthetic grades and unchanged sibling records.
- Fix QA selectors for account mutations/deletion: await search response and scope button to the specific visible user card/row, addressing strict-mode ambiguity in the classroom core gate (50659780580).
- Release gate: TypeScript, complete Vitest, all opt-in PostgreSQL tests on disposable loopback DB, build, localhost browser regression suite; no deploy until all green.

## Remaining P0 boundaries
- Explicit authorized deletion still physically deletes the selected row under the existing policy; no tombstone or undo is introduced. A future retention/archive policy is needed to prevent a deleted attempt from being recreated by a later authorized retry, and requires a separately reviewed durable data model.
- Next audit: administrative exam delete/visibility/metadata/clone routes verify actor role before entering the exam transaction but do not currently repeat that check under a lock. Design a consistent lock order with concurrent submission FK insertion, account changes and classroom dependencies before changing behavior.
- Classroom branch 0579b5e synchronized to 950fcbf and passed both disposable gates (50665265887: 400 unit + 33 PG + 2 classroom browser; 50665265857: 400 unit + 22 PG + 58 core browser). Classroom remains QA only, awaiting separately approved migration.

Gate passed at 59e125b (50665654011): TypeScript, 392 unit + 24 disposable PostgreSQL tests, production build, 60 actual localhost desktop/mobile flows. Initial browser fixture expected 403 instead of middleware's 401 for anonymous requests; corrected fixture tests both anonymous 401 and authenticated student 403; release runtime files identical to the green QA tree.
