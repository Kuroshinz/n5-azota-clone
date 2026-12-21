# P0 print / Word export authorization and integrity

Base main f419f0b. The print screen previously fetched a paper without expected actor; an account switch could silently open a full manager paper. It also let non-managers select an answer key, rendering redacted true/false answers as incorrect, and placed the unescaped title into the HTML-based Word document.

Print now verifies the expected current actor including an explicit guest binding on read-only detail, hides unconfirmed content, aborts obsolete requests, and supports a same-account retry on failure. Server manager flag exclusively enables answer key and explanation controls; unknown true/false answers display a dash, never fabricate a false key. Escape title interpolation in generated Word HTML. Existing public question-only print and scheduling/locked restrictions remain in force.

New unit and disposable browser tests: guest versus owner print controls, mismatched manager cookie rejection, private content and export unavailable, same-account retry, escaped actual Word file and desktop/mobile layout. Prior scheduled exam print denial gate remains. No production DB/data/schema/config/secret changes; pending full gates before main.
