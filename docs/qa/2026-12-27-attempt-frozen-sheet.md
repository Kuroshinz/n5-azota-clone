# P0 — make the sealed answer sheet explicit

Production base c10ca4a. Previously submitted, timed-out or auto-collected
answers were rejected by event handlers but controls looked editable. Listening
could continue without counting a completed play after sealing the draft.
Render disabled answer/flag controls, remove and pause active exam audio while
frozen, keep review navigation and the existing retry/export/recovery actions.
Teacher read-only previews retain audio. Guard flag callbacks at the same
synchronous boundary as answers. No change to deadline, score or server lease.

Acceptance: hold a real localhost submission, assert all three answer types,
flag and audio freeze, then fail the response, reload the exact pending draft,
review single question, retry and verify one real disposable grade. Desktop
and mobile, full Vitest including PostgreSQL, production build and full browser
gate required. No production DB writes, schema, config or secrets.
