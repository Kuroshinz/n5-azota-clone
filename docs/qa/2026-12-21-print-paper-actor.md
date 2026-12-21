# P0 print / Word export authorization and integrity

Base main f419f0b. The print screen previously fetched a paper without expected actor; an account switch could silently open a full manager paper. It also let non-managers select an answer key, rendering redacted true/false answers as incorrect, and placed the unescaped title into the HTML-based Word document.

Print now verifies the expected current actor including an explicit guest binding on read-only detail, hides unconfirmed content, aborts obsolete requests, and supports a same-account retry on failure. Server manager flag exclusively enables answer key and explanation controls; unknown true/false answers display a dash, never fabricate a false key. Escape title interpolation in generated Word HTML. Existing public question-only print and scheduling/locked restrictions remain in force.

New unit and disposable browser tests: guest versus owner print controls, mismatched manager cookie rejection, private content and export unavailable, same-account retry, escaped actual Word file and desktop/mobile layout. Prior scheduled exam print denial gate remains. No production DB/data/schema/config/secret changes; pending full gates before main.

Follow-up: the old sheet generated blank extra columns and printed A/B/C/D bubbles for every question (including true/false and short-answer). The new response sheet groups types exactly as the print document, uses actual choices, gives two unmarked true/false bubbles per sub-item, and a blank field for short answers. Regression uses a mixed fixture with intentionally interleaved types and two choices; verifies sheet rows 1–3 and no fabricated answer. Keep the updated combined print branch in QA until the full gate passes.

Synchronized with gradebook main 88a8ddf (exact QA 683dcaf, gate 50771796255: 466 regular and 81 PostgreSQL, 86 browser flows). Result-view and print guards plus mixed response sheet are now one combined QA candidate; do not promote based on individual older base gates. Full combined gate required.

Verified production candidate: combined QA 9cef969 passed workflow 50773659308, job 156682259559: TypeScript, production build, 472 regular + 81 disposable PostgreSQL = 553 Vitest, and 90 desktop/mobile localhost browser flows including mixed answer sheet, account mismatch recovery and escaped Word export. Runtime source/tests/scripts identical to verified QA. Classroom remains separate, not activated.
