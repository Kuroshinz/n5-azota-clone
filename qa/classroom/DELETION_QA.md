# P0 — Classroom retention at existing deletion boundaries (QA only)

Base: `1162e1d`. Existing class foreign keys correctly reject destructive operations, but main deletion routes previously returned generic 503 for assigned exams or retained classroom accounts instead of a meaningful conflict. This change is strictly QA-only, not a production migration.

- Under the existing ordered parent `FOR UPDATE` locks, check class assignment dependencies (including cancelled assignments) and all seven direct classroom-user references (including inactive membership, sealed roster and grant/cancellation/revocation actors). Return explicit 409 with `EXAM_HAS_ASSIGNMENTS` or `USER_HAS_CLASSROOM_RECORDS`. Existing submission/author protections remain first; mixed bulk deletion remains atomic.
- No new schema, database URL, secret, or production configuration. Queries are skipped before accessing classroom tables unless the exact disposable classroom URL and flag match. Foreign keys still enforce retention if an association races deletion.
- Regression: guarded-off query mock, teacher/admin exam single/bulk, admin user single/bulk (owner and inactive member), empty exam/account successful deletion, concurrent pending assignment or enrollment. Browser: existing assignment, teacher's normal dashboard deletion conflict and retained card, then full class attempt/gradebook workflow at desktop and mobile.
- Verification: run against synthetic localhost PostgreSQL; workflow is limited to the QA branch with isolated PostgreSQL and fake fixture credentials. No merge to main or enablement until the classroom release checklist and explicit migration approval.

## Kết quả gate
- Run [50561151666](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50561151666) trên `cf632c5`: TypeScript, Vitest, PostgreSQL, production build, cả hai viewport pass.
- Merge main verified `5f0a64f` vào QA `101d68b`. Run [50561362375](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50561362375): 278 unit/API không DB + 24 test classroom SQL/API (gồm cả các guard không DB), production build, Chromium 1280×800 và 390×844 tất cả pass. Thử xóa đề đã giao từ dashboard thường trước khi có bài nộp, 409 và giữ nguyên đề; toàn bộ vòng đời lớp vẫn đạt.
- Không merge QA classroom vào main; không thay schema/config production. Tiếp tục bảo vệ bản nháp classroom, rồi đánh giá các bước còn lại trong RELEASE_READINESS.md.
