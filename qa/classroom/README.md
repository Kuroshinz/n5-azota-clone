# QA-only classroom and assignment prototype (initial service phase)
The initial service phase was not part of the production app. No Prisma schema/migration change. Apply only to an isolated local database named zenox_qa_classroom. The prototype deliberately supports registered students and one attempt per assignment; a later policy can extend attempts without invalidating prior grades.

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

Giai đoạn prototype là service + schema tách biệt, không có UI/API production; xem giai đoạn UI/API QA bên dưới. Không merge main.

## UI/API QA — 18/12/2026
Tiếp nối prototype `98a8085` trên main `5fd3c0c`. Trang `/qa/classroom` và API `/api/qa/classroom` chỉ mở nếu hai DB URL khớp chính xác, là PostgreSQL loopback `127.0.0.1`, tên DB đúng `zenox_qa_classroom`, và có cờ QA. Guard chạy trước xác thực/DB ở route. Không dùng app production, không thêm link vào menu chính, không thay Prisma schema hay cấu hình bí mật.

- Giáo viên tạo lớp, thêm học sinh theo số điện thoại đăng ký chính xác, bỏ khỏi lớp, chọn đề thuộc mình, thời điểm mở/hạn nộp theo giờ địa phương. Bài đã giao giữ roster cũ; không cấp ngược cho thành viên mới. UI thống kê số bài nộp trên số được giao.
- Học sinh xem bài được giao, bắt đầu/tiếp tục một lượt; bản nháp localStorage theo account + attempt + version, tải JSON trước khi mất phiên; reload không gia hạn, chấm bằng snapshot, nộp lại không đổi điểm. UI hỗ trợ trắc nghiệm/đúng-sai/trả lời ngắn. API không lấy actor từ body, không gửi đáp án hoặc dữ liệu lớp khác.
- TypeScript pass; toàn bộ Vitest 248 pass, 20 opt-in skipped khi không có DB; 9/9 QA classroom test riêng trên PostgreSQL disposable (2 test red API trước triển khai, green sau). Production build pass. Chromium localhost 1280×800 và 390×844, timezone Asia/Ho_Chi_Minh: tạo lớp, thêm/xóa học sinh, giao đề, người ngoài bị từ chối; cùng attempt/deadline sau reload, khôi phục đáp án, đổi đáp án đề nguồn vẫn chấm đúng theo bản giao, giữ điểm và thống kê; 2/2 pass, không tràn ngang. Localhost tắt cờ QA/DB: cả page và API trả HTTP 404 với cookie giả.
- Chưa đưa main: chưa tích hợp publication policy (prototype hiển thị điểm), gradebook/hủy giao/gia hạn, policy quyền mời thành viên, đồng bộ draft đa thiết bị và phục hồi/tải draft từ danh sách nếu lượt đã hết hạn. Đề nguồn có audio/giám sát/đảo thứ tự chưa được chuyển vào UI QA. Timer UI hiện dựa đồng hồ client, server mới là nguồn quyết định hạn. Cần migration additive được phê duyệt trước khi production. Tiếp theo làm các khoảng trống P0 này và thiết kế teacher/student navigation, kiểm thử hồi quy main.

## Clock/draft QA — 18/12/2026
- API trả mốc thời gian server cùng deadline cố định. Đồng hồ UI tính từ mốc đó và thời gian đơn điệu của trình duyệt, không phụ thuộc đồng hồ hệ điều hành; server vẫn xác thực hạn khi nộp. Độ trễ mạng có thể gây lệch hiển thị nhỏ, không gia hạn thực tế.
- Danh sách bài đã có lượt thi chưa nộp cho phép tải JSON nháp theo tài khoản/lượt trên thiết bị, không yêu cầu mở lại lượt. Khi không có dữ liệu lưu, thông báo rõ. Không thay đổi quy tắc hết hạn hoặc tự động nộp.
- TypeScript pass; 248 Vitest pass (20 opt-in skipped); 9/9 test classroom PostgreSQL giả lập, test mốc server RED trước fix rồi GREEN; production build pass. Chromium localhost desktop 1280×800 và mobile 390×844 đều pass hồi quy lớp/giao đề/roster/snapshot, tải JSON sau reload và tiếp tục nộp được khi đồng hồ client lệch +1 giờ. Tải khi đã quá hạn thực tế chưa được mô phỏng bằng trình duyệt; nút tải không gọi API mở lượt.
- Chỉ nhánh QA, chưa merge/deploy. Các khoảng trống kết quả/gradebook/gia hạn/chính sách và phê duyệt migration vẫn còn. Tiếp theo: kiểm thử tải sau hết hạn thực tế, chính sách công bố kết quả và sổ điểm chỉ đọc trên QA.

## Result privacy/gradebook QA — 18/12/2026
- Snapshot thêm chính sách công bố kết quả lấy từ cấu hình đề lúc giao; không thay đổi bởi chỉnh sửa đề nguồn. Chính sách hidden che cả điểm và tổng điểm trong response nộp/retry và danh sách học sinh, vẫn lưu điểm thật. Mặc định cũ không có trường policy được giữ tương thích. Chưa hỗ trợ xem chi tiết đáp án đối với score_and_answers (chỉ xem điểm như score_only).
- Sổ điểm chỉ đọc cho chủ lớp, từ roster đã giao chứ không từ danh sách lớp hiện tại. Học sinh/người ngoài bị chặn; kết quả không chứa đáp án hoặc số điện thoại. Trạng thái chưa bắt đầu/chưa nộp/đã nộp. Không tích hợp vào sổ điểm production, không thay dữ liệu thật.
- Schema QA thay đổi riêng trên file prototype; chạy lại với DB disposable mới. Không chạy SQL này trên production. Chưa có migration dữ liệu phiên bản prototype cũ, vì DB này được tái tạo khi test.
- P0 còn lại: thử tải draft sau hạn thật, xử lý hủy/gia hạn theo chính sách rõ, duyệt câu trả lời khi cho phép, tích hợp gradebook/attempt với bảo vệ xóa và migration được cấp quyền.
- Kết quả gate: TypeScript pass, full Vitest 248 pass/21 opt-in skipped; PostgreSQL classroom 10/10 pass (hidden policy RED trước fix, GREEN sau), production build pass. Chromium localhost desktop 1280×800 + mobile 390×844 2/2 pass cả luồng trước và mới: điểm hidden không hiện sau nộp/reload; teacher xem điểm thật, student/outsider gọi gradebook bị 403; không tràn ngang. Chỉ giữ QA, không merge main.

## Cancellation lifecycle QA — 18/12/2026
- Giáo viên sở hữu lớp có thể hủy bài giao sau xác nhận rõ, không thể hoàn tác. Cancellation marker bất biến nằm ngoài snapshot, giữ roster, lượt thi, bản nháp và điểm đã nộp. Retry của bài đã chấm trả đúng điểm cũ; học sinh chưa nộp không thể bắt đầu/tiếp tục/nộp mới. Học sinh và người ngoài không có quyền hủy.
- Hủy và start/submit khóa row snapshot theo thứ tự nhất quán, kiểm tra marker sau lock để không có bài nộp lọt qua sau khi hủy commit. UI tải lại trạng thái khi server trả 409, giữ câu trả lời đang nhập; tải JSON từ danh sách sau reload. Không tự xóa bản nháp.
- Gate: TypeScript, toàn bộ Vitest 248 pass/23 opt-in skipped, 12/12 test PostgreSQL classroom (RED quyền hủy, GREEN; kiểm thử submit cạnh tranh transaction), production build, 2/2 Chromium localhost desktop 1280×800 và mobile 390×844: hủy đang thi, chặn nộp, tải lại JSON đúng lượt/đáp án và giữ bài trước, cùng hồi quy các luồng cũ. Chỉ QA; không đổi Prisma schema, không migration/DB production.
- Chưa có thông báo hủy realtime; lúc đang thi chỉ xác nhận lại khi thao tác server hoặc reload. Tiếp tục: gia hạn có giới hạn rõ và phục hồi draft khi server xác nhận hết hạn (không tự gia hạn lượt); thiết kế phê duyệt migration.

## Expired attempt/draft QA — 18/12/2026
- API danh sách bài giao tính trạng thái theo đồng hồ DB: chưa mở, hết cửa sổ giao, có thể bắt đầu, đang làm, hết hạn lượt, đã nộp hoặc đã hủy. Lượt đã nộp ưu tiên giữ kết quả. Trả deadline lượt cùng attempt ID, không cấp lượt khác.
- UI hiển thị trạng thái, tắt nút bắt đầu/tiếp tục nếu chưa mở/hết hạn/hủy; có làm mới danh sách thủ công. Server vẫn là gate; nếu deadline đổi trạng thái khi đang mở trang, 409 kích hoạt refresh nhưng không xóa nháp. Tải JSON từ danh sách không gọi mở lượt.
- Gate: TypeScript, full Vitest 248 pass/24 opt-in skipped, PostgreSQL classroom 13/13 (test trạng thái RED/GREEN), production build pass, Chromium localhost 2/2 desktop 1280×800 + mobile 390×844. Dùng fixture DB disposable chuyển deadline sang quá khứ sau khi nhập đáp án; server từ chối 409 thực tế, reload hiện hết hạn và tải đúng JSON, hồi quy cancel, gradebook, privacy, roster/version và không lệch mobile.
- Chỉ QA, không production DB. Trạng thái danh sách là snapshot lúc tải, có nút làm mới; chưa polling realtime, chưa có gia hạn hay nộp bù. Cần merge main mới vào chuỗi QA trước khi tích hợp và kiểm thử migration được cấp quyền.

## Individual extra time QA — 18/12/2026
- Đồng bộ main `37225f4` bằng merge vào chuỗi QA `1bef95b`; không merge classroom vào main.
- Chính sách thử nghiệm bảo thủ: chủ lớp gia hạn duy nhất một lần cho một lượt đã bắt đầu chưa nộp (5–120 phút, trong vòng 7 ngày từ hạn giao), kể cả lượt đã hết hạn; deadline mới = max(deadline gốc, giờ DB lúc cấp) + số phút. Cho phép vượt cửa sổ đóng bài đã giao chỉ với lượt được cấp, không mở bài cho học sinh khác, không cấp lượt mới, không sửa snapshot/điểm đã chấm. Retry cùng số phút trả cùng deadline; số khác bị từ chối. Giáo viên xác nhận rõ, xem hạn và số phút trong sổ điểm; học sinh làm mới/tiếp tục lại đúng lượt hoặc đồng bộ giờ đang làm, không ghi đè câu trả lời chưa lưu.
- Marker gia hạn bất biến tách khỏi attempt; khóa parent assignment rồi attempt, start/submit kiểm tra marker sau khi khóa parent; hủy có ưu tiên ngăn thao tác chưa nộp. Mở lại cùng ID/version, deadline thực tế lấy từ DB, bài đã nộp giữ điểm.
- Gate: TypeScript, full Vitest 251 pass/25 opt-in skipped, PostgreSQL classroom 14/14 (RED trước quyền, GREEN; 2 request đồng thời cùng deadline, sai quyền, sai assignment, đã nộp/hủy/quá 7 ngày, sibling deadline giữ nguyên), production build, 2/2 Chromium localhost desktop 1280×800 và mobile 390×844. Hồi quy lớp, roster/version, quyền, gradebook, hidden, hủy, hết hạn, tải draft; teacher cấp 15 phút cho lượt hết hạn, student làm mới và nộp cùng ID/version/đáp án, gradebook đúng 10/10 và không tràn ngang. Không schema/DB production.
- Giới hạn: không thông báo realtime, không cấp lại cho cả lớp/người chưa bắt đầu, chưa có nộp bù riêng hay phê duyệt migration. Policy 1 lần/7 ngày là đề xuất QA, không áp dụng production khi chưa được phép. Tiếp theo: nộp bù cho người chưa bắt đầu, theo dõi trạng thái an toàn.

## Makeup window QA — 18/12/2026
- Merge main `83a1a7b` vào chuỗi classroom `a922896` trước gate. Chính sách thử nghiệm: chủ lớp cấp một cửa sổ làm bù riêng cho học sinh thuộc roster đã giao, chưa từng bắt đầu, chỉ sau khi hạn gốc đóng và trong 7 ngày, 5–120 phút kể từ clock DB. Không cấp cho học sinh ngoài roster, bài hủy, lượt đã tồn tại (dùng gia hạn nếu đủ điều kiện); retry cùng thời lượng trả cùng cửa sổ. Không thay danh sách lớp/snapshot/hạn của học sinh khác. Lượt mở trong cửa sổ làm bù bị giới hạn bởi thời gian đề và hạn cửa sổ, một ID/lượt duy nhất.
- Marker grant bất biến, FK roster; grant và start khóa parent nhất quán. UI teacher cấp từ sổ điểm sau xác nhận, trạng thái học sinh được giao hiển thị cửa sổ làm bù, làm mới danh sách để bắt đầu; điểm chấm từ đề đã giao. Không migration DB production.
- Gate: TypeScript, full Vitest 254 pass/26 opt-in skipped, 15/15 PostgreSQL classroom (RED quyền grant, GREEN, retry đồng thời, sai quyền/roster, quá tham số, trước hạn, đã có lượt, hủy, sibling không được mở), production build, Chromium localhost 2/2 desktop 1280×800 và mobile 390×844: giao đề đã đóng, grant 30 phút, học sinh làm mới/mở lượt 10 phút/nộp đúng 10/10; hồi quy gia hạn/nháp/hủy/roster/snapshot/grade/privacy và không tràn ngang.
- Chỉ QA, không deploy lớp học. Policy 1 lần/7 ngày là đề xuất bảo thủ, chưa notification realtime hoặc quy trình duyệt yêu cầu nộp bù, cần phê duyệt migration trước production.

## Individual assignment revocation QA — 20/12/2026
- Đồng bộ chuỗi classroom `a15eda3` với main `f561df4`. Chủ lớp có thể thu hồi riêng một học sinh trong roster đã giao nếu chưa nộp; không xoá roster, lượt thi hoặc bản nháp. Không thu hồi bài đã nộp, không ảnh hưởng học sinh khác, không sửa phiên bản đề hoặc điểm. Marker append-only theo assignment/student, retry cùng yêu cầu không đổi thời điểm. Chặn bắt đầu/tiếp tục/nộp và cấp gia hạn/làm bù sau thu hồi; giao đề hoặc hủy cả lớp giữ quy tắc riêng.
- UI teacher có xác nhận rõ và hiển thị số đã thu hồi trên mẫu roster gốc; student thấy trạng thái thu hồi và vẫn tải được draft cùng attempt ID/version. Không thông báo realtime, không phục hồi tự động; chính sách một chiều là đề xuất QA bảo thủ. Chỉ dùng schema QA trên DB localhost dùng một lần, không migration production.
- RED API quyền thu hồi rồi GREEN. Gate cuối trên main `f561df4`: TypeScript pass, full Vitest 262 pass/29 opt-in skipped, PostgreSQL classroom 18/18 pass (kiểm tra quyền, retry đồng thời, giữ roster, chặn trước khi bắt đầu và race submit/revoke chỉ một thao tác thắng, không sửa điểm), production build pass, Chromium localhost desktop 1280×800/mobile 390×844 2/2 pass: teacher thu hồi riêng người đang làm, 409 khi nộp, sau reload tải cùng draft ID/version/đáp án, học sinh khác vẫn nộp 10/10, sổ điểm giữ đúng trạng thái. Hồi quy lớp, roster, quyền, nháp, snapshot, publication, hủy, hết hạn, gia hạn và làm bù, không tràn ngang. Không đưa classroom vào main.
- Tiếp theo: chuẩn bị UI xuất sổ điểm theo roster/snapshot và trạng thái, chỉ trên QA; cần duyệt migration trước production.

## Verified gradebook CSV QA — 20/12/2026
- Đồng bộ main mới `d034a7e`. Sổ điểm QA trả trạng thái xác định bằng clock DB (đã nộp/hủy/thu hồi/hết hạn/chưa mở/chưa bắt đầu/đang làm). Teacher tải CSV theo roster gốc, lớp/tên đề, ID giao và phiên bản snapshot, ID học sinh/lượt, trạng thái, điểm gốc/thang/điểm quy 10 (chỉ đã nộp), các mốc giờ VN, gia hạn/làm bù; dữ liệu chưa nộp để trống, điểm 0 thật giữ nguyên. Escape công thức/quote giống teacher CSV hiện có.
- Xuất luôn gọi API gradebook xác minh quyền và dữ liệu mới, không tải dữ liệu stale nếu lỗi. Không thêm PII ngoài roster owner đang thấy, không đổi schema so với QA revocation, không ghi DB.
- RED/GREEN unit 1 test; gate cuối TypeScript pass, full Vitest 265 pass/29 opt-in skipped; PostgreSQL classroom 18/18 pass; production build pass; Chromium localhost 2/2 desktop 1280×800/mobile 390×844. Mô phỏng lỗi API 503 không tải CSV stale, retry thành công file đúng 2 học sinh roster, cùng snapshot version, người bị thu hồi ô điểm trống, người đã nộp 10/10. Hồi quy quyền, roster/lượt/nháp, snapshot, hủy, hết hạn, gia hạn, làm bù, thu hồi và không tràn ngang. Chỉ QA, chưa đưa main.
- P0 tiếp theo: bảo vệ roster và attempt đã lưu ở cấp DB QA, không cho thao tác vô tình xoá/regrade.

## Immutable roster/attempt DB hardening QA — 20/12/2026
- Chỉ schema QA disposable. Seal roster và assignment snapshot trong cùng transaction; constraint trigger deferred bắt buộc seal cùng transaction, chặn thêm người sau khi giao, trigger chặn sửa/xóa roster/seal. Không thay roster khi thu hồi, gia hạn, làm bù.
- Attempt không được xóa; chỉ chuyển từ chưa nộp sang đã nộp một lần, khóa ID học sinh/giao/lượt, started_at và deadline gốc; gia hạn vẫn là marker riêng. Khi đã nộp, cấm sửa điểm, đáp án hoặc bất kỳ trường nào. CHECK điểm hữu hạn và nằm trong thang, không đổi cách chấm. Quyền DB đặc quyền/triggers bị vô hiệu hóa nằm ngoài phạm vi prototype. Không migration production.
- RED trực tiếp SQL đã chứng minh roster có thể bị xóa trước fix; fixture test hết hạn trước đây ghi đè deadline được thay bằng lượt lịch sử hoặc chờ hạn DB thực, không dùng đường vòng trigger. Gate cuối: TypeScript pass, toàn bộ Vitest 265 pass/30 opt-in skipped, production build pass, PostgreSQL local 19/19, Chromium localhost 2/2 (1280×800 và mobile). SQL chặn sửa/xóa/thêm roster sau khi seal, tạo assignment không seal, xóa attempt, sửa deadline gốc hoặc sửa điểm/đáp án đã nộp; regression kiểm tra hết hạn bằng đồng hồ DB thực, giữ draft và các luồng lớp học trước đó. Chưa merge main, không deploy lớp học, không migration production.


## Verified QA handoff — 20/12/2026
- `101d68b`: deletion dependency protections; `92d4964`: malformed/wrong-version and stale-tab draft preservation; `3733439`: frozen score-and-answers review plus strict disposable DB guard; `fe76030`: semantic validation against immutable assigned snapshot and atomic rejection of empty roster. See individual QA files and [latest successful gate](https://github.com/Kuroshinz/n5-azota-clone/actions/runs/50583298816): TypeScript/build, 286 non-DB Vitest + 25 classroom PostgreSQL tests, 2/2 desktop/mobile full lifecycle. No class code is promoted to main or production database altered. Next: explicit unsupported features contract (audio/shuffle/proctor), consent and privacy, integration/read-model boundaries, additive migration rehearsal only after review. No migration permission assumed.
