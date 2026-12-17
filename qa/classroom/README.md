# QA-only classroom and assignment prototype
Not part of the production app. No Prisma schema/migration change. Apply only to an isolated local database named zenox_qa_classroom. The prototype deliberately supports registered students and one attempt per assignment; a later policy can extend attempts without invalidating prior grades.

Design: teachers own classrooms and the exams they can assign. In one DB transaction, create assignment with an immutable copy of question content/keys, a server-generated version and roster snapshot from active class members. Assignment access is explicit and never based on the public share link. Students do not receive answers and may resume one attempt without changing its server deadline. Grade against the immutable assignment snapshot even after source exam edits. Submitted attempts return stored grade on retry; no rewrite. All FK relationships in new tables restrict deletion so a class/assignment cannot orphan exam results.

Limitations: no UI or HTTP routes; no real-world migration, assignment cancellation/revocation or attendance/import yet, no multi-device drafts, no production result-publication policy or gradebook integration; source exam exists alongside the prototype assignment grade, so production deletion/grade APIs must be extended before integration. Membership removal only affects future assignments; explicit assignment roster revocation is a later policy.

## Kết quả QA (18/12/2026)

5 test PostgreSQL local + 1 test guard URL đã pass: giáo viên chỉ thao tác lớp và đề của mình; snapshot danh sách giao giữ nguyên khi thêm hoặc bỏ học sinh; 2 request mở bài đồng thời nhận cùng ID và deadline, khởi tạo lại service không mất lượt; câu hỏi không có đáp án, đề nguồn lỗi bị từ chối trước khi giao; chỉnh nguồn sau giao không đổi đáp án chấm, nộp lại không ghi đè điểm; chặn ngoài giờ, hết hạn, người ngoài lớp và FK xóa dữ liệu đang dùng. Trigger chặn UPDATE/DELETE snapshot đề đã giao.

### Chạy lại (chỉ DB mới, giả lập localhost)
Tạo database PostgreSQL trống tên `zenox_qa_classroom` trên máy local, rồi chạy:

```bash
export ZENOX_QA_LOCAL_DB=1
export ZENOX_CLASSROOM_QA_URL=postgresql://qa@127.0.0.1:55438/zenox_qa_classroom
bash qa/classroom/run-local.sh
```

Script từ chối URL không đúng DB localhost hoặc thiếu cờ QA. Không thêm vào Prisma schema/app runtime/build pipeline. Không có migration production, không kết nối tới DB production.

### P0 kế tiếp trước khi cân nhắc main
1. Thiết kế migration additive, kiểm tra version DB và phương án rollback chỉ trên QA. Chỉ áp dụng production khi được cấp phép.
2. Nối quyền từ API auth hiện hành; học sinh không truyền ID actor; teacher UI quản lý lớp, thêm/xóa thành viên, giao đề với lịch và deadline trong giờ VN.
3. Quyết định rõ chính sách hủy/gia hạn, thu hồi giao đề, nộp bù, số lượt, nhận kết quả theo chính sách đề. Bảo toàn snapshot và bài đã chấm.
4. Mở đề từ assignment bằng route riêng; không đoán ID để vào; tải draft theo ID lượt, không thể tạo lượt mới bằng reload, cập nhật các query điểm/kết quả/leaderboard và bảo vệ xóa theo các bảng mới.
5. Kiểm thử giao diện desktop/mobile trên localhost, cạnh tranh transaction, lỗi DB, quyền teacher/student/guest, tích hợp toàn bộ TypeScript/Vitest/build và QA trước main.

Nhánh này chỉ là thử nghiệm service + schema tách biệt, chưa có UI/API production và chưa nghiệm thu tích hợp; không merge main.
