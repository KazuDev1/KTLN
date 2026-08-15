# Yêu cầu giao tiếp giữa Backend và Mobile (Backend-Mobile Contract Requirements)

| Chức năng (Capability) | Vai trò | Dữ liệu/Ngữ nghĩa yêu cầu (Request semantic) | Phản hồi / Xử lý lỗi nghiệp vụ |
|---|---|---|---|
| Kiểm tra điều kiện vay (Eligibility) | Người vay | Không yêu cầu tham số đặc biệt | Trả về kết quả: Đủ điều kiện, các nguyên nhân chặn, và độ trễ của dữ liệu (freshness) |
| Danh sách Sản phẩm vay | Người vay | Kèm theo ngữ cảnh điều kiện vay của người dùng | Trả về danh sách và phiên bản các sản phẩm đang hoạt động, phù hợp với người dùng |
| Nhập thông tin / Xem trước lịch trả nợ | Người vay | Sản phẩm vay đã chọn và dữ liệu đầu vào | Trả về báo giá canonical stateless; không tạo Loan trong Mongo |
| Nộp hồ sơ (Submit) | Người vay | Xác nhận Preview, accepted fingerprint và khóa idempotency | Backend revalidate, tạo `DRAFT` rồi trả về mã Loan/state theo lifecycle; an toàn khi nộp trùng lặp |
| Danh sách khoản vay của tôi / Chi tiết / Tiến trình | Người vay | Cung cấp mã Khoản vay (thuộc sở hữu cá nhân) | Trả về trạng thái quy trình nghiệp vụ và độ trễ dữ liệu |
| Lịch trả nợ chính thức | Người vay | Cung cấp mã Khoản vay (thuộc sở hữu cá nhân) | Trả về dữ liệu từ mô hình đọc (read model) hoặc lịch trả nợ do Fineract cung cấp |
| Yêu cầu thanh toán trả nợ | Người vay | Cung cấp Khoản vay, số tiền, mã xác thực Smart OTP (theo chính sách) | Trả về trạng thái tài chính đang chờ xử lý hoặc đã xác nhận thành công |
| Thị trường (Marketplace) / Gọi vốn | Nhà đầu tư | Cung cấp số tiền góp vốn, mã Khoản vay, mã xác thực Smart OTP | Trả về số tiền còn thiếu; báo lỗi nếu có xung đột (conflict) |
| Thẩm định / Phê duyệt | Nhân viên / Quản trị viên | Gửi quyết định phê duyệt/từ chối kèm lý do | Trả về trạng thái đã chuyển đổi và được lưu vết kiểm toán |

**Quy tắc chung:** Tất cả các API (endpoints) đều bắt buộc phải có xác thực (bearer auth); quyền sở hữu của Người vay đối với khoản vay sẽ được Backend tự động xác định từ phiên đăng nhập. Các đường dẫn URL chính xác hiện đang mang tính đề xuất (PROPOSED) trừ khi đã được xây dựng sẵn. Giao diện Mobile phải hiển thị các thông báo lỗi nghiệp vụ một cách rõ ràng (semantic errors), khóa các nút thao tác để chặn nộp trùng lặp, và phải chủ động làm mới (refresh) trạng thái giao diện sau bất kỳ hành động thay đổi dữ liệu nào (mutation).
