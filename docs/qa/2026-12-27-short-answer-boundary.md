# P0 — prevent sealing an oversized editable answer

Production 8263547. The existing submission API rejects text longer than
16,384 UTF-16 characters, but the exam could accept a large paste and only
fail after sealing the sheet. Share the existing limit; retain the exact
input, draft and export, mark the field invalid, suppress the costly invalid
math preview, and block manual submission until corrected. Navigation and
editing remain available. At timeout/automatic collection the original bytes
remain authoritative; no trimming or invented grade, existing server
validation and recovery/export rules stay unchanged.

Unit parity for Unicode and historic data, actual desktop/mobile browser
oversized paste, export, reload, correction and one disposable grade. Full
TypeScript/Vitest/PostgreSQL/build/localhost gate before production.
