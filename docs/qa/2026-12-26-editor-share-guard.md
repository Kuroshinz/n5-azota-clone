# P0/P1 — verify saved paper before copying link in editor

The teacher list and Share modal already revalidate, but editor shortcut copied a stale link unconditionally. Reuse read-only current actor + exact saved revision check; a stale/failed response never reaches clipboard or erases unsaved question/title changes. A verified private paper is explicitly labeled; a public link refers to the saved server paper rather than unsaved form. Clipboard failure offers a selectable link, no false success. In-flight checks are invalidated by load/save/route/account change.

No schema/config/secret changes, no production writes. Gate all TypeScript/Vitest/build/PG + production localhost desktop/mobile with synthetic teacher cookies, external revision, private/public and blocked clipboard. This batch is independent of the teacher draft QA branch; combine and re-run both before any combined promotion.
