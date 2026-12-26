# P0 — protect source text while document extraction is pending
Base: production main 390c882, exact tree 263af7e94e4edf6f59323b7c0bda599c191458f1.
- File extraction is operation-scoped: only the current reader may commit text, file metadata, title, progress or errors. Cancelling or switching to editing invalidates local reads and aborts pending server fallback; older tasks cannot clear a new reader's progress or overwrite newer text.
- Confirm before replacing a nonempty source. Keep existing source on invalid/empty/failed/cancelled import, preserve manually edited question history for explicit reconciliation, and restore the working change-file picker in text mode. A local parser that cannot be interrupted may still finish internally, but its result is ignored.
- Test cancellation with controlled delayed File.text, interleaved generations, actual same-tab persisted draft, retry, invalid/empty file, explicit decline, real file chooser and reload on desktop/mobile. No production DB/credentials or schema changes.
- Gate: exact clean tree TypeScript, full Vitest (including disposable PG opt-in), production build and all existing localhost browser regressions plus new scenario.
