# P0: confirmed single-submission deletion

Base: 950fcbf. Scope: admin/owner delete action; no schema, production data, credentials or configuration changes.
- List issues an opaque, domain-separated HMAC over the actual stored submission fields (including malformed historic answer and report bytes).
- Require a confirmed current revision for DELETE. Stale or missing confirmation fails closed; old tabs need to refresh. Recheck actor privileges and lock the row transactionally before comparing and deleting.
- Desktop/mobile dialog identifies submission, exam, and confirmed score; on conflict reload list without automatic retry.
- Preserve intentional authorized single deletion policy; no bulk deletion or automatic deletion, and no modification of sibling grades or learner access rules.
- Regression: API denial/stale/missing/malformed/current cases, PostgreSQL concurrent grade change and actor demotion, actual desktop/mobile production localhost UI with synthetic grades and unchanged sibling records.
- Fix QA selectors for account mutations/deletion: await search response and scope button to the specific visible user card/row, addressing strict-mode ambiguity in the classroom core gate (50659780580).
- Release gate: TypeScript, complete Vitest, all opt-in PostgreSQL tests on disposable loopback DB, build, localhost browser regression suite; no deploy until all green.
