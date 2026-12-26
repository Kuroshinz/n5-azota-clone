# Listening attempt continuity

Base main: 61be9e2 — immediate answers and review/navigation context.
Previously QuestionCard owned its own listening count; changing layout or
reloading reset a learner's count. Store completed-play counts per question in
the existing version/identity-bound attempt draft. Old or invalid optional
metadata does not invalidate answers; restore only valid question-local counts.
Preserve the existing policy: completed playback consumes a turn; paused or
unlimited playback does not. No new server enforcement, schema, API, or
production configuration. SessionStorage is per tab and not tamper-proof; old
drafts without a count start at zero; interrupted incomplete playback can restart.

Acceptance: local fake PCM playback (silent fixture, no external requests),
pause/resume, separate questions, all/single layout, reload same attempt,
limit reached remains locked, exact official answers and a single grade.
Run full TypeScript, Vitest including disposable Postgres, production build,
and desktop/mobile localhost regression before main.
