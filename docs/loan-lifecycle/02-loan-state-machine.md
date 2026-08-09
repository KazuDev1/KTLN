# State Machine của Khoản vay (Loan State Machine)

## Các trạng thái (States)
Vòng đời của một khoản vay bao gồm các trạng thái chính: `DRAFT`, `SUBMITTED`, `CREDIT_ASSESSMENT`, `APPROVED`, `FUNDING`, `FUNDED`, `ACTIVE`, `REPAID`, `SETTLED`, `REJECTED` và `CANCELLED`. Việc quản lý tính sẵn sàng của hợp đồng (Contract readiness) và chi tiết giải ngân hiện đang được đề xuất dưới dạng dữ liệu chỉ đọc (read-state) cho đến khi vấn đề `DECISION-001` được chốt.

## Chuyển đổi trạng thái

| Trạng thái hiện tại | Sự kiện | Trạng thái tiếp theo | Điều kiện | Tác nhân |
|---|---|---|---|---|
| `DRAFT` | Nộp hồ sơ (submit) | `SUBMITTED` | Hồ sơ đáp ứng điều kiện vay, thông tin đầu vào hợp lệ và người dùng đã đồng ý với lịch trả nợ dự kiến. | Người vay |
| `SUBMITTED` | Đưa vào hàng đợi chấm điểm AI | `CREDIT_ASSESSMENT` | Hệ thống đã lưu lại thành công bản ghi tĩnh (snapshot) của các điều khoản vay. | Backend |
| `CREDIT_ASSESSMENT` | Ra quyết định | `APPROVED` hoặc `REJECTED` | Dựa trên kết quả tự động từ hệ thống (quy tắc nghiệp vụ) hoặc quyết định thẩm định thủ công. | Hệ thống / Nhân viên thẩm định |
| `APPROVED` | Mở gọi vốn | `FUNDING` | Hệ thống được cấu hình theo luồng "Phê duyệt trước, Gọi vốn sau". | Backend |
| `FUNDING` | Đóng góp khoản đầu tư cuối cùng | `FUNDED` | Tổng số tiền huy động bằng đúng với số tiền yêu cầu vay. | Nhà đầu tư |
| `FUNDED` | Xác nhận giải ngân thành công | `ACTIVE` | Hợp đồng đã được ký và Tài khoản khoản vay (Loan Account) đã được tạo trên Fineract. | Quá trình đồng bộ từ Fineract |
| `ACTIVE` | Hoàn tất mọi nghĩa vụ tài chính | `REPAID` hoặc `SETTLED` | Fineract xác nhận khoản vay đã được thanh toán hoặc tất toán hoàn toàn. | Quá trình đồng bộ từ Fineract |
| Bất kỳ trạng thái nào trước giải ngân | Hủy bỏ hoặc Từ chối | `CANCELLED` hoặc `REJECTED` | Dựa trên chính sách, có lý do cụ thể và lưu lại dấu vết kiểm toán. | Tác nhân có thẩm quyền |

## Các chuyển đổi không hợp lệ
- Từ `ACTIVE` quay lại `SUBMITTED`.
- Từ `REJECTED` chuyển thành `ACTIVE`.
- Từ `CANCELLED` chuyển thành `FUNDED`.
- Từ `FUNDED` quay lại `DRAFT`. 

**Quy tắc bắt buộc:** MongoDB không được phép đánh dấu khoản vay là `ACTIVE` trước khi nhận được xác nhận chính thức từ Fineract.

## Hiện trạng hệ thống
Ở phiên bản hiện tại, hệ thống mới chỉ ép buộc và hỗ trợ việc tạo hồ sơ ở trạng thái `SUBMITTED` và quản lý quá trình đóng góp đầu tư ở các trạng thái `FUNDING` và `FUNDED`.
