# Giai đoạn 12 — Khoản vay hoạt động và Theo dõi trả nợ (Active Loan and Repayment Read Model)

## Mục tiêu
Hiển thị trạng thái của khoản vay (dư nợ, kỳ thanh toán) cho Người vay sau khi giải ngân mà không xảy ra xung đột dữ liệu với hệ thống tài chính lõi Fineract.

## Dữ liệu và Quyền sở hữu
MongoDB có thể đóng vai trò làm hệ thống lưu trữ phục vụ việc đọc (read model). Nó lưu đệm (cache) các thông tin như: dư nợ gốc, ngày đến hạn/số tiền của kỳ tiếp theo, số tiền đã thanh toán, trạng thái thanh toán, Số ngày quá hạn (DPD), Nhóm nợ, kèm theo mốc thời gian lấy dữ liệu (source timestamp). 

Fineract là hệ thống sở hữu và quản lý Lịch trả nợ chính thức, tiền lãi, các loại phí, phí phạt, số dư và toàn bộ việc hạch toán các khoản thanh toán (payment posting).

## Quy tắc nghiệp vụ, Các trường hợp lỗi và Cơ chế khôi phục
Quá trình đồng bộ dữ liệu từ Fineract về MongoDB sẽ được thực hiện qua cơ chế lắng nghe sự kiện (events) hoặc lấy dữ liệu định kỳ (polling). Giao diện phải hiển thị rõ thời gian cập nhật dữ liệu (độ trễ - freshness) và có cơ chế đối soát khi dữ liệu giữa hai hệ thống có sự chênh lệch. 

Ở phiên bản hiện tại của Backend, lịch trả nợ đang hiển thị chỉ là bản dự kiến, và API gửi yêu cầu trả nợ chỉ mới tạo ra một bản nháp yêu cầu (PENDING request) chứ không phải là hạch toán tài chính chính thức. 

Thứ tự phân bổ tiền thanh toán (allocation order) khi người dùng trả nợ (ví dụ: trừ vào Phí phạt -> Lãi phạt -> Lãi suất -> Nợ gốc) sẽ phụ thuộc vào cấu hình chính sách đã chốt trên Fineract.

## Trách nhiệm hệ thống, Thông báo, Nhật ký kiểm toán và Bảo mật
Backend chịu trách nhiệm xây dựng mô hình dữ liệu đọc (read model). Mobile có trách nhiệm dán nhãn rõ ràng để phân biệt đâu là lịch trả nợ chính thức và đâu là lịch dự kiến, đồng thời đảm bảo Người vay chỉ có thể xem được dữ liệu khoản vay của chính mình. 

Hệ thống sẽ gửi thông báo khi khoản vay sắp đến hạn, đã quá hạn hoặc đã được thanh toán. 

Cần lưu lại nhật ký kiểm toán (audit) về quá trình đồng bộ và mã tham chiếu giao dịch. 

**Điều kiện nghiệm thu:** Ứng dụng chỉ cập nhật đã thanh toán sau khi nhận được xác nhận chính thức từ Fineract; dữ liệu bộ đệm (cache) cũ không được phép kích hoạt bất kỳ hành động tài chính mới nào.

## Thành phần phụ thuộc và Các vấn đề cần quyết định
- Phụ thuộc vào quá trình Giải ngân và mức độ tích hợp với Fineract.
- **Vấn đề cần quyết định (Open Question):** Lựa chọn giữa webhook hay polling, thời gian trễ cho phép của dữ liệu (SLA), chính sách phân bổ dòng tiền khi thanh toán, và cơ chế phân chia tiền trả nợ cho các Nhà đầu tư (Investor distribution).
