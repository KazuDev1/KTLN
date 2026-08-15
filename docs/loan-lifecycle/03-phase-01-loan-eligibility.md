# Giai đoạn 1 — Kiểm tra điều kiện vay (Loan Eligibility)

## Mục tiêu
Trước khi cho phép tạo yêu cầu vay, Backend phải kiểm tra lại xem Người vay (Borrower) có đáp ứng đầy đủ các điều kiện vay hay không. Việc kiểm tra này cũng sẽ được thực hiện lại một lần nữa tại thời điểm người dùng nộp hồ sơ (Submit). Kết quả kiểm tra điều kiện vay tại bước này chỉ có giá trị tạm thời, không phải là một sự phê duyệt vĩnh viễn đối với khoản vay.

## Ý nghĩa nghiệp vụ
Dựa trên yêu cầu từ tài liệu gốc, Người vay (Borrower) phải đáp ứng các điều kiện sau:
- Đã hoàn tất xác thực danh tính điện tử (eKYC VERIFIED).
- Đã thiết lập mã PIN giao dịch (Transaction PIN).
- P2P Credit Score nội bộ phải thuộc thang 403–706 và có hạn mức lớn hơn 0.
- Không nằm trong Nhóm nợ từ nhóm 3 trở lên (Debt Group 3+).

## Điều kiện trước khi thực hiện, Dữ liệu đầu vào và Quy tắc nghiệp vụ
Hệ thống Backend sẽ tổng hợp và kiểm tra trạng thái định danh, kết quả eKYC, cấu hình mã PIN, điểm hồ sơ và lịch sử nợ xấu của người dùng. Hệ thống tuyệt đối không tin tưởng vào các cờ (flags) trạng thái tài chính do client/thiết bị của người dùng gửi lên. 

Hệ thống sẽ chặn không cho vay nếu Người vay rơi vào một trong các trường hợp: KYC chưa được phê duyệt, sai vai trò người dùng (không phải Borrower), chưa có mã PIN, điểm tín dụng dưới ngưỡng cho phép, hoặc đang nằm trong Nhóm nợ xấu từ 3 trở lên. 

Dữ liệu về Số ngày quá hạn (Days Past Due - DPD) bắt buộc phải được lấy trực tiếp từ Fineract hoặc thông qua một quá trình đồng bộ có ghi nhận thời điểm lấy dữ liệu (timestamp).

## Trạng thái, Dữ liệu và Hệ thống chịu trách nhiệm
Quá trình này không làm thay đổi trạng thái của khoản vay (Loan). MongoDB sẽ ghi lại thời điểm kiểm tra, phiên bản chính sách được áp dụng, các thông tin dùng để đánh giá và độ trễ của dữ liệu (freshness). Fineract là nguồn dữ liệu chính thức quản lý các thông tin về DPD và Dư nợ.

## Thành phần phụ thuộc và Trách nhiệm hệ thống
Giai đoạn này phụ thuộc vào các dịch vụ xác thực (auth), định danh điện tử (eKYC), dịch vụ hồ sơ người dùng (profile) và quá trình đồng bộ dữ liệu từ Fineract. Backend chịu trách nhiệm thực thi các quy tắc kiểm tra. Mobile có nhiệm vụ hiển thị lý do từ chối (nếu có) và hướng dẫn người dùng thử lại (retry). Fineract cung cấp thông tin về lịch sử nợ xấu tài chính.

## Các trường hợp lỗi, Cơ chế khôi phục, Thông báo, Nhật ký kiểm toán và Bảo mật
Nếu một hệ thống nguồn (ví dụ eKYC hoặc Fineract) gặp sự cố và không thể truy cập, hệ thống phải trả về thông báo lỗi "dịch vụ tạm thời không khả dụng, vui lòng thử lại", chứ không được đánh dấu là Người vay "không đủ điều kiện". 

Hệ thống cần lưu lại nhật ký kiểm toán (audit) khi hồ sơ bị chặn hoặc khi có sự can thiệp bỏ qua quy tắc (override) từ nhân viên. Người vay chỉ được phép xem kết quả đánh giá của chính mình.

## Điều kiện nghiệm thu và Các vấn đề cần quyết định
- Người dùng đủ điều kiện sẽ xem được danh sách các Sản phẩm vay.
- Người dùng vi phạm KYC/mã PIN/điểm tín dụng/nhóm nợ sẽ bị chặn không cho tạo hồ sơ vay.
- Đầu ra của giai đoạn này là giao diện kiểm tra điều kiện; giai đoạn tiếp theo là Sản phẩm vay.
- **Vấn đề cần quyết định (Open Question):** Quy định đối với Người vay từng thuộc nhóm 3 nhưng đã tất toán khoản nợ, thời gian chặn bao lâu đối với các lỗi, chính sách xử lý dữ liệu cũ (stale data) và việc cho phép vay nhiều khoản cùng lúc (concurrent active loans).
