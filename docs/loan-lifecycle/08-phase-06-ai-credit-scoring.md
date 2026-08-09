# Giai đoạn 6 — Chấm điểm tín dụng bằng AI (AI Credit Scoring)

## Mục tiêu
Thu thập kết quả đánh giá rủi ro từ dịch vụ AI (AI Risk Score) một cách đáng tin cậy sau khi hồ sơ vay được nộp. Cần lưu ý rằng dịch vụ AI chỉ đóng vai trò hỗ trợ cung cấp thông tin tham khảo, không bao giờ thay thế nguồn dữ liệu tài chính chính thức và không có quyền quyết định phê duyệt cuối cùng.

## Dữ liệu đầu vào, Quy tắc nghiệp vụ và Dữ liệu
Dữ liệu đầu vào gửi cho dịch vụ AI bao gồm bản ghi tĩnh (snapshot) của hồ sơ vay cùng với các thông tin đặc trưng (features) và lịch sử hoạt động của Người vay được phép sử dụng. 

Đầu ra của mô hình AI sẽ trả về Điểm rủi ro AI (AI Risk Score), xác suất vỡ nợ (probability of default), mức độ rủi ro, khuyến nghị hệ thống, mã tham chiếu dùng để giải thích mô hình, phiên bản mô hình và thời điểm đánh giá. 

Cần phân biệt rõ: Điểm tín dụng nội bộ (Internal Credit Score) là chỉ số dùng để đánh giá điều kiện vay ngay từ đầu dựa trên chính sách hiện tại của nền tảng; trong khi Điểm rủi ro AI là kết quả chuyên sâu từ mô hình AI phục vụ trực tiếp cho khâu thẩm định và phê duyệt khoản vay.

## Trạng thái, Quyền sở hữu và Thành phần phụ thuộc
Khoản vay chuyển từ trạng thái `SUBMITTED` sang `CREDIT_ASSESSMENT` trong lúc chờ kết quả đánh giá. MongoDB lưu giữ trạng thái của nhiệm vụ gọi AI và toàn bộ bản ghi (snapshot) kết quả. Dịch vụ AI chịu trách nhiệm về thuật toán tính toán và phiên bản mô hình. Ở bước này, hệ thống Fineract không tham gia và không cần thiết để xác định tính đúng đắn của mô hình AI.

## Các trường hợp lỗi, Cơ chế khôi phục và Trách nhiệm hệ thống
Nếu gọi dịch vụ AI bị quá thời gian (timeout), trả về kết quả không hợp lệ hoặc dịch vụ bị sập tạm thời, hệ thống bắt buộc phải giữ nguyên hồ sơ vay và thiết lập trạng thái đọc là `AI_PENDING` hoặc `RETRY_REQUIRED`. 

Cơ chế thử lại (retry) phải đảm bảo tính idempotent (lặp lại an toàn) tương ứng với bản ghi hồ sơ và phiên bản mô hình cụ thể; tuyệt đối không được tự ý ghi đè một kết quả AI đã hoàn thành trước đó nếu không có cơ chế lưu vết kiểm toán theo phiên bản (versioned audit). 

Backend có nhiệm vụ đưa vào hàng đợi và thực hiện thử lại tự động; Mobile sẽ hiển thị trạng thái "đang xử lý" thay vì hiển thị một điểm số giả hay báo lỗi thất bại.

## Thông báo, Nhật ký kiểm toán, Bảo mật và Điều kiện nghiệm thu
- Hệ thống chỉ gửi thông báo `AI_SCORING_COMPLETED` sau khi đã nhận và lưu trữ kết quả hợp lệ.
- Ghi nhận nhật ký kiểm toán (audit) về mã băm (hash) của toàn bộ dữ liệu đầu vào, phiên bản mô hình và kết quả trả về. 
- Người vay (Borrower) hoàn toàn không có quyền can thiệp hay chỉnh sửa bất kỳ thông tin đầu vào và đầu ra nào của quá trình này.
- **Điều kiện nghiệm thu (Acceptance Criteria):** Hồ sơ có kết quả AI hợp lệ sẽ được chuyển sang bước thẩm định; các lỗi timeout phải tự động khôi phục được và việc gọi AI nhiều lần không được làm mất lịch sử đánh giá.

## Các vấn đề cần quyết định (Open Questions)
Việc cấu hình các ngưỡng điểm (thresholds), chính sách tự động từ chối (auto-reject policy), quy trình quản trị các trường dữ liệu (feature governance), cơ chế cho phép nhân viên ghi đè kết quả AI (manual override) và chính sách lưu trữ dữ liệu mô hình hiện vẫn đang chờ được chốt.
