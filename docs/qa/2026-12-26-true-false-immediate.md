# True/false rapid answer durability (P0)

Base production: 1e93b40 (immediate answer persistence). QuestionCard used
a rendered snapshot of all subanswers, so multiple events in one JS task could
overwrite another subpart before a new render. Apply a single subpart delta
against the latest exam answer ref instead; practice uses a functional state
update. Existing timing, submission, storage conflict and score rules remain
unchanged. Add accessible names to the two exam layout buttons on mobile.

Acceptance: unit tests retain false and replace only the intended key.
Disposable production localhost gate exercises rapid selections and correction
in both layouts, same-attempt reload, exact server payload and one grade of 10,
desktop/mobile. Full existing unit, Postgres and browser regression required.
No production data, secrets, schema or settings touched. Classroom QA is a
separate branch; use the same delta approach there after its gate.
