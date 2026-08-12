# Giai đoạn 10 — Khởi tạo khoản vay trên Fineract (Fineract Loan Provisioning)

## Mục tiêu
Tạo mới hoặc tìm lại chính xác một Tài khoản khoản vay (Loan Account) trên hệ thống Fineract cho những hồ sơ vay hợp lệ và đã được phê duyệt.

## Thông tin ánh xạ và Quyền sở hữu dữ liệu
Thông tin được ánh xạ như sau:
- Người dùng P2P (P2P User) -> Khách hàng trên Fineract (Fineract Client)
- Sản phẩm vay P2P -> Sản phẩm vay trên Fineract (Fineract Loan Product)
- Hồ sơ vay trên MongoDB -> Tài khoản khoản vay trên Fineract (Fineract Loan Account)

MongoDB lưu trữ các mã định danh của Fineract (như `fineractLoanId`, `fineractClientId`, `fineractLoanProductId`), mã giao dịch ngoại vi (`externalId`), trạng thái đồng bộ, số lần thử lại và các mốc thời gian. 

Fineract là nguồn dữ liệu chính thức tuyệt đối đối với các thông tin tài chính cốt lõi của khoản vay.

## Quy tắc nghiệp vụ, Các trường hợp lỗi và Cơ chế khôi phục
Quá trình khởi tạo bắt buộc phải sử dụng một mã `externalId` kết hợp khóa idempotency (bất biến) để đảm bảo không tạo trùng lặp giao dịch; luôn phải tìm kiếm xem tài khoản đã tồn tại chưa trước khi ra lệnh tạo mới; và chỉ được lưu thông tin ánh xạ lên MongoDB sau khi đã nhận được phản hồi thành công từ Fineract. 

Nếu có sự cố gián đoạn mạng (network uncertainty), trạng thái của khoản vay phải là đang chờ đối soát (`PENDING_RECONCILIATION`), tuyệt đối không được tự ý gọi API tạo tài khoản lần thứ hai. 

Nếu cập nhật trên MongoDB bị lỗi sau khi Fineract đã tạo tài khoản thành công, hệ thống phải có cơ chế đối soát lại bằng `externalId`. Ở phiên bản hiện tại, hệ thống đã hỗ trợ tạo tự động Client và Tài khoản thanh toán (Savings) khi đăng ký, nhưng chưa hỗ trợ tự động tạo Tài khoản khoản vay (Loan Account).

## Trách nhiệm hệ thống, Bảo mật, Nhật ký kiểm toán và Điều kiện nghiệm thu
Backend là trung tâm điều phối toàn bộ luồng này; Fineract chịu trách nhiệm kiểm tra tính hợp lệ của sản phẩm, khách hàng và tài khoản theo chuẩn tài chính; Mobile chỉ có chức năng hiển thị tiến độ tạo tài khoản. 

Hệ thống phải lưu vết kiểm toán (audit) về các trạng thái ánh xạ: yêu cầu tạo, đã xác nhận thành công hoặc lỗi. 

**Điều kiện nghiệm thu:** Quá trình thử lại (retry) không bao giờ được phép tạo ra trùng lặp Loan Account; mỗi thông tin ánh xạ phải là duy nhất; MongoDB không được tự suy diễn trạng thái tài chính mà chưa có xác nhận từ Fineract.

## Thành phần phụ thuộc và Các vấn đề cần quyết định
- Phụ thuộc vào quá trình Phê duyệt, Ký hợp đồng và quyết định `DECISION-001`.
- Đầu ra là một Tài khoản khoản vay hợp lệ trên Fineract; giai đoạn tiếp theo là Giải ngân.
- **Vấn đề cần quyết định (Open Question):** Khởi tạo tài khoản trước hay sau khi Phê duyệt; và quy trình phê duyệt tài khoản nội bộ trên chính Fineract sẽ được thiết kế ra sao.
