# P0 — An toàn nhật ký giám sát
- Từ main `c70f5f2`. Không đánh mất câu trả lời hoặc điểm chỉ vì telemetry thứ cấp từ thiết bị thiếu/hỏng. Chuẩn hóa counter và sự kiện, bỏ sự kiện sai kiểu, bảo toàn sự kiện hợp lệ, cắt tối đa 5000 sự kiện/512 ký tự mỗi ghi chú và đặt marker telemetryIncomplete. Không sửa dữ liệu lịch sử; chuẩn hóa khi đọc, kể cả admin list/detail và retry. Cảnh báo ở kết quả, sổ điểm, admin và CSV không giả định nhật ký thiếu là sạch.
- Telemetry vẫn do client cung cấp, không phải bằng chứng gian lận/tuân thủ; chưa có xác minh phía máy chủ hoặc thay đổi schema. Các giới hạn là lựa chọn QA bảo thủ.
- RED/GREEN test grade/payload, TypeScript và test đích đã qua. Full Vitest, build, PG localhost và browser desktop/mobile đang chạy; chưa merge nếu thiếu gate.
