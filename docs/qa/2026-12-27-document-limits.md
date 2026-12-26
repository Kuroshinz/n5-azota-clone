# P0 – bounded document import (QA 2026-12-27)
Base: main 28a03f75fd5c09ef6db1422a617e4ad5a02c357f.
- DOCX: check normal single-disk ZIP header/directory, entry count, ranges, duplicates and expansion claims before loading. Drain actual inflated entry streams with per-entry and aggregate bounds; reject unsupported/corrupt packages instead of partial import. Cap XML, image output/count, and table expansion.
- PDF: read first page to obtain total, cap 300 pages, extract batches with cumulative text limit, dispose parser on success and failure. Both formats: 32 MiB input, 8 Mi UTF-16 code units output; server ingress remains 4.2 MiB.
- Create and edit: local policy errors preserve source/questions and do not upload to fallback. API returns bounded safe 413/422 with no-store. No DB/schema/config changes.
- Limits are conservative and may require splitting legitimate large documents. Not a sandbox or a guarantee for arbitrary PDF page internals, XML parsing, WMF processing, or wall-clock execution; isolated parser/timeout work remains separate.
- Gate: full TypeScript, Vitest, production build and worker traces, disposable PostgreSQL suite and desktop/mobile localhost regression, including tiny synthetic DOCX metadata and 301-page blank PDF. No production credentials/data used. Do not promote until successful.
