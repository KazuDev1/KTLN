# Giai đoạn 11 — Giải ngân (Disbursement)

## Mục tiêu
Thực thi việc xuất tiền giải ngân cho Người vay và chỉ cập nhật trạng thái thành công khi có xác nhận giao dịch tài chính hợp lệ từ Fineract.

## Điều kiện trước khi thực hiện và Quy tắc nghiệp vụ
Hồ sơ vay phải thỏa mãn toàn bộ các điều kiện: đã được phê duyệt, đã ký đầy đủ các hợp đồng bắt buộc, đã huy động đủ vốn (nếu chính sách có yêu cầu), đã có Tài khoản khoản vay hợp lệ trên Fineract, có tài khoản nhận tiền chính chủ, và đã đến hạn giải ngân hoặc có sự cho phép thủ công. 

Backend sẽ gửi yêu cầu giải ngân sang Fineract, sau đó mới đồng bộ kết quả về MongoDB. MongoDB không bao giờ được phép tự chuyển trạng thái khoản vay thành Đã giải ngân (`DISBURSED`) hoặc Đang hoạt động (`ACTIVE`) nếu chưa nhận được phản hồi thành công từ Fineract.

## Các trường hợp lỗi và Cơ chế khôi phục
Nếu Fineract từ chối hoặc báo lỗi, khoản vay sẽ giữ nguyên ở trạng thái đã duyệt hoặc sẵn sàng giải ngân (`APPROVED` / `READY_FOR_DISBURSEMENT`). 

Nếu xảy ra lỗi quá hạn kết nối (timeout) hoặc không rõ kết quả từ Fineract, hệ thống sẽ chuyển sang chế độ đối soát (reconciliation) dựa trên mã tham chiếu giao dịch bên ngoài; bất kỳ nỗ lực gửi thử lại (retry) nào cũng phải mang theo khóa idempotency. 

Nếu quá trình đồng bộ (update) trên MongoDB bị lỗi sau khi Fineract đã giải ngân thành công, hệ thống coi đây là lỗi đồng bộ dữ liệu (sync pending), tuyệt đối không được thực hiện lệnh hoàn tác tài chính (financial rollback). 

Nếu việc lưu sự kiện giải ngân lên Blockchain bị lỗi, hệ thống đánh dấu trạng thái là `auditPending` và sẽ thử ghi lại sau; tuyệt đối không đảo ngược (reverse) lệnh giải ngân trên Fineract chỉ vì lỗi ghi kiểm toán (audit).

## Trách nhiệm hệ thống, Thông báo, Bảo mật và Điều kiện nghiệm thu
Backend đóng vai trò điều phối và đối soát dữ liệu; Fineract là hệ thống thực thi giao dịch tài chính và trả về trạng thái chính thức; Mobile chỉ hiển thị trạng thái đang xử lý hoặc đã xác nhận. Hệ thống sẽ gửi thông báo giải ngân thành công sau khi hoàn tất. 

Hệ thống phải lưu vết kiểm toán (audit) khi yêu cầu giải ngân được tạo (`DISBURSEMENT_REQUESTED`) và khi giải ngân thành công (`CONFIRMED`). 

**Điều kiện nghiệm thu:** Giải ngân thất bại không được phép đánh dấu khoản vay là đang hoạt động (`ACTIVE`); người dùng bấm nút giải ngân nhiều lần (duplicate click) không được phép tạo ra giao dịch giải ngân kép.

## Thành phần phụ thuộc và Các vấn đề cần quyết định
- Phụ thuộc vào Hợp đồng, chính sách Gọi vốn và Khởi tạo tài khoản Fineract.
- Đầu ra của giai đoạn này là Khoản vay chuyển sang trạng thái Đang hoạt động (Active Loan).
- **Vấn đề cần quyết định (Open Question):** Quy định về quyền phê duyệt giải ngân thủ công, chính sách chọn ngày giải ngân và kênh giải ngân đích (receiving rail).
