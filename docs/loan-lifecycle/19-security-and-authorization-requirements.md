# Yêu cầu về Bảo mật và Phân quyền (Security and Authorization Requirements)

## Phân quyền Người vay (Borrower)
Người vay chỉ được phép tạo, đọc, xem trước báo giá, nộp hồ sơ và thanh toán cho khoản vay của chính mình. Backend phải tự động trích xuất mã người vay (`borrowerId`) từ token đăng nhập (token); client (Mobile/Web) tuyệt đối không được phép tự thiết lập hoặc thay đổi các thông tin nhạy cảm như trạng thái khoản vay, điểm AI, kết quả phê duyệt, số tiền đã gọi vốn, các mã định danh của Fineract, chữ ký hợp đồng hay mã giao dịch kiểm toán (audit transaction ID).

## Phân quyền Nhà đầu tư (Investor) và Nhân viên (Employee)
Nhà đầu tư chỉ được phép góp vốn vào những khoản vay đã được đăng tải công khai trên thị trường (Marketplace) ở trạng thái đang mở gọi vốn; API gọi vốn hiện tại yêu cầu Nhà đầu tư phải có eKYC hợp lệ và xác thực bằng Smart OTP. 

Việc phê duyệt của Nhân viên hoặc Quản trị viên phải được hệ thống cấp quyền rõ ràng và phải lưu lại dấu vết kiểm toán đầy đủ; tuyệt đối không để xảy ra tình trạng Người vay tự phê duyệt hồ sơ của chính mình (Borrower self-approval). Các thao tác tài chính nhạy cảm phải bắt buộc sử dụng Smart OTP hoặc mã PIN giao dịch tùy theo chính sách hiện hành, không được phép chỉ xác thực lỏng lẻo ở tầng giao diện (UI-only gate).

## Biện pháp kiểm soát bảo mật chung
- Bắt buộc áp dụng khóa idempotency cho các thao tác ghi.
- Kiểm tra quyền sở hữu dữ liệu (ownership) và vai trò người dùng (role) trước mọi thao tác.
- Kiểm tra tính bất biến của bản ghi tĩnh (immutable snapshot/version checks).
- Áp dụng giới hạn tỷ lệ gọi API (rate limiting).
- Xóa bỏ hoặc làm mờ dữ liệu nhạy cảm trong nhật ký hệ thống (redacted logs).
- Dữ liệu eKYC và dữ liệu tài khoản phải tuân theo nguyên tắc quyền tối thiểu (least privilege).
- Các thông tin xác thực hệ thống (provider credentials), token, mã PIN, mã OTP và toàn bộ thông tin định danh tài khoản tuyệt đối không bao giờ được xuất hiện trong các thông báo hệ thống hoặc nhật ký kiểm toán (audit logs).
