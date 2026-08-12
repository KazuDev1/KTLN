# Giai đoạn 2 — Sản phẩm vay (Loan Products)

## Mục tiêu
Cung cấp danh sách các Sản phẩm vay (Loan Product) đang hoạt động (active) và phù hợp với điều kiện của người dùng. Một Sản phẩm vay chỉ là một khuôn mẫu (template) chứa các chính sách cốt lõi, không phải là một khoản vay (Loan) thực tế của người dùng.

## Dữ liệu đầu vào, Quy tắc nghiệp vụ và Quy tắc kiểm tra dữ liệu
Mỗi Sản phẩm vay cần có một mã sản phẩm (code), tên hiển thị, mã ID sản phẩm tương ứng trên Fineract (loanProductId), giới hạn về số tiền và kỳ hạn vay, chính sách lãi suất cơ bản hoặc lãi suất theo mức độ rủi ro, phương thức và chu kỳ trả nợ, các loại phí, chính sách phí phạt (penalty), trạng thái hoạt động (active) và phiên bản chính sách có hiệu lực. 

Các danh mục như Sinh viên (Student), Tiêu dùng (Consumer) và Doanh nghiệp (Business) là những yêu cầu từ tài liệu gốc nhưng chưa phải là danh mục sản phẩm chính thức cuối cùng. Hệ thống phải kiểm tra quy tắc dữ liệu để đảm bảo sản phẩm đang ở trạng thái hoạt động, phù hợp với hồ sơ của người dùng và các thông số (số tiền, kỳ hạn) nằm trong giới hạn cho phép.

## Trạng thái, Dữ liệu và Hệ thống chịu trách nhiệm
Quá trình này không liên quan đến trạng thái của Khoản vay (Loan state). 

Có hai phương án quản lý Sản phẩm vay:
- **Phương án A:** Danh mục sản phẩm và siêu dữ liệu (metadata) được lưu trên MongoDB và được ánh xạ (mapping) sang Fineract.
- **Phương án B:** Quản lý hoàn toàn trên Fineract.

**Đề xuất cải tiến (Proposed Improvement):** Lưu trữ danh mục sản phẩm phục vụ quá trình đọc (read catalog) có quản lý phiên bản trên MongoDB, đồng thời sử dụng Fineract làm hệ thống quản lý chính đối với các cấu hình tài chính cốt lõi.

## Thành phần phụ thuộc và Trách nhiệm hệ thống
Backend trả về danh sách các Sản phẩm vay đang hoạt động và đáp ứng điều kiện. Mobile chỉ làm nhiệm vụ hiển thị, tuyệt đối không được ghi cứng (hardcode) mức lãi suất sẽ áp dụng cho người dùng. Fineract là hệ thống duy nhất nắm quyền cấu hình về mặt tài chính của sản phẩm.

## Các trường hợp lỗi, Cơ chế khôi phục, Thông báo, Nhật ký kiểm toán và Bảo mật
Nếu một sản phẩm bị vô hiệu hóa hoặc bị thay đổi phiên bản chính sách, hệ thống phải yêu cầu Người vay (Borrower) chọn lại sản phẩm và nhận báo giá mới. Hệ thống phải ghi nhận nhật ký kiểm toán (audit) khi một sản phẩm được phát hành hoặc chỉnh sửa. Chỉ có nhân viên được cấp quyền mới có thể cấu hình Sản phẩm vay.

## Điều kiện nghiệm thu và Các vấn đề cần quyết định
- Hệ thống chỉ hiển thị những sản phẩm đang hoạt động và tương thích với Người vay.
- Thay đổi cấu hình Sản phẩm vay không được làm ảnh hưởng đến các hồ sơ đã nộp từ trước.
- Giai đoạn này phụ thuộc vào kết quả của Giai đoạn Kiểm tra điều kiện vay.
- Đầu ra của giai đoạn này là Sản phẩm vay và phiên bản chính sách được chọn; giai đoạn tiếp theo là Tạo bản nháp.
- **Vấn đề cần quyết định (Open Question):** Xác định hệ thống chịu trách nhiệm quản lý danh mục Sản phẩm vay (catalog owner) và chính sách lãi suất sẽ được tính toán thế nào.
