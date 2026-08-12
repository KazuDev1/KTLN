# Giai đoạn 4 — Xem trước lịch trả nợ (Repayment Preview)

## Mục tiêu
Hiển thị dự toán chi tiết về dư nợ gốc, tiền lãi, số tiền thanh toán từng kỳ, tổng số tiền phải trả và các ngày đến hạn trước khi Người vay (Borrower) chính thức xác nhận nộp hồ sơ vay.

## Quy tắc nghiệp vụ, Quy tắc kiểm tra dữ liệu và Quyền sở hữu
Bản xem trước được tính toán dựa trên Sản phẩm vay, số tiền, kỳ hạn, chính sách lãi/phí và ngày giải ngân dự kiến do Backend suy diễn. Preview nhận input trực tiếp và không yêu cầu Loan `DRAFT` đã tồn tại; việc mở, refresh hoặc tính lại Preview không tạo hoặc cập nhật Loan trong MongoDB. Fingerprint được tạo từ dữ liệu canonical của Backend/Fineract để dùng khi Submit.

Cần lưu ý: Lịch trả nợ dự kiến này KHÔNG mang tính chất pháp lý chính thức. Backend gọi Fineract `calculateLoanSchedule` làm nguồn tính toán canonical nhưng không tạo Loan Account và không persist Loan chỉ để preview; Fineract vẫn là hệ thống chịu trách nhiệm quản lý và xuất Lịch trả nợ chính thức sau khi Tài khoản khoản vay (Loan Account) được khởi tạo và giải ngân thành công.

## Trạng thái, Thành phần phụ thuộc và Trách nhiệm hệ thống
Việc xem trước lịch trả nợ không làm thay đổi trạng thái của Khoản vay và không cần Loan document. Backend resolve borrower/client, product, eligibility và gọi Fineract `calculateLoanSchedule`; Backend trả về một báo giá chứa cấu trúc dữ liệu mô tả (semantic quote). Mobile chỉ hiển thị và không được tự ý thực hiện các phép tính cộng dồn mang tính quyết định.

## Các trường hợp lỗi, Cơ chế khôi phục, Nhật ký kiểm toán và Bảo mật
Nếu báo giá hết hạn, cấu hình Sản phẩm vay thay đổi, hoặc điều kiện vay của người dùng thay đổi, hệ thống yêu cầu tính toán và cung cấp một báo giá mới. Hệ thống phải lưu lại dấu vết kiểm toán (audit) mỗi khi bản xem trước được tạo hoặc được người dùng chấp nhận. Người vay chỉ có quyền xem bản nháp và báo giá của chính mình.

## Điều kiện nghiệm thu, Phạm vi và Các vấn đề cần quyết định
- Bản xem trước phải minh bạch, có chú thích rõ ràng đây là "Lịch dự kiến"; Lịch trả nợ chính thức sẽ thay thế nó ở các bước sau.
- Đầu ra của giai đoạn này là một báo giá đã được Người vay xác nhận; giai đoạn tiếp theo là Nộp hồ sơ vay, lúc đó Backend mới materialize `DRAFT` sau khi revalidate.
- **Vấn đề cần quyết định (Open Question):** So sánh giữa công cụ xem trước của Fineract với bộ tính toán nội bộ của P2P, và quy định đưa các loại phí/phí phạt vào bảng tính toán.
