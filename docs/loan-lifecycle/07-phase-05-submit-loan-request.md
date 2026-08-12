# Giai đoạn 5 — Nộp hồ sơ vay (Submit Loan Request)

## Mục tiêu
Chuyển đổi một bản nháp hợp lệ thành một Yêu cầu vay (Loan Request) bất biến (immutable) để hệ thống bắt đầu quá trình thẩm định.

## Điều kiện trước khi thực hiện, Dữ liệu đầu vào và Quy tắc nghiệp vụ
Hệ thống sẽ thực hiện kiểm tra lại một lần nữa các điều kiện vay (Eligibility), trạng thái của Sản phẩm vay và báo giá mà người dùng đã chấp nhận. 

Dữ liệu đầu vào mang theo accepted input/preview fingerprint (đồng thời là khóa idempotency của lần materialize draft), xác nhận đồng ý của người dùng và một khóa đảm bảo tính idempotent (idempotency key - tránh tạo trùng lặp giao dịch). Backend phải revalidate lại eligibility, product, credit limit, debt group, amount, term và requested rate; không tin các tổng tiền, phí hoặc schedule do Mobile gửi.

Hệ thống sẽ "chụp" và lưu cứng (snapshot) mã định danh sản phẩm, phiên bản, số tiền, kỳ hạn, mức lãi suất được áp dụng, các loại phí, chính sách phạt, phương thức trả nợ, các giả định của báo giá và thông tin tài khoản nhận tiền. Client (Mobile/Web) tuyệt đối không được phép tự thiết lập mã người vay (borrowerId), trạng thái khoản vay, điểm tín dụng, trạng thái huy động vốn hoặc các mã định danh của hệ thống Fineract.

## Trạng thái, Dữ liệu và Hệ thống chịu trách nhiệm
Sau khi các kiểm tra cuối cùng và fingerprint canonical hợp lệ, Backend mới tạo Loan ở trạng thái `DRAFT`; thao tác nộp hiện tại tiếp tục chuyển `DRAFT` sang `SUBMITTED`, sau đó sang `CREDIT_ASSESSMENT`. MongoDB chịu trách nhiệm lưu trữ hồ sơ vay, bản ghi tĩnh (snapshot) và quản lý hàng đợi gửi tin nhắn (outbox). Preview trước đó không tạo bản ghi.

Tại giai đoạn này, hệ thống tuyệt đối không khởi tạo Tài khoản khoản vay (Loan Account) trên Fineract và không thực hiện việc "đặt chỗ" (reserve) nguồn vốn từ Nhà đầu tư. 

Ở phiên bản hiện tại, hệ thống mới chỉ hỗ trợ việc tạo hồ sơ ở trạng thái `SUBMITTED`; tính năng lưu bản ghi tĩnh (snapshot) và khả năng xử lý lặp không tạo giao dịch trùng (idempotency) là những yêu cầu bắt buộc phải phát triển.

## Các trường hợp lỗi, Cơ chế khôi phục và Trách nhiệm hệ thống
Nếu client gửi một yêu cầu với cùng một khóa idempotency đã từng sử dụng, hệ thống sẽ trả về thông tin của khoản vay đã tạo trước đó thay vì tạo mới. Việc nộp hồ sơ đồng thời (concurrent submit) phải tuân theo chính sách kiểm soát số lượng khoản vay đang hoạt động của mỗi người dùng. 

Nếu điều kiện vay hoặc cấu hình Sản phẩm vay có thay đổi ngay tại thời điểm nộp, hệ thống sẽ từ chối và không tạo ra hồ sơ vay lỗi (partial Loan). 

Nếu việc gọi sang dịch vụ AI bị lỗi, hệ thống phải đảm bảo nhiệm vụ gửi AI được lưu trữ an toàn và có thể chờ xử lý tiếp. Backend phải lưu dữ liệu một cách toàn vẹn (atomic). Mobile phải khóa nút nộp để chặn double-submit và hiển thị mã Khoản vay (Loan ID) cùng tiến trình xử lý cho người dùng.

## Thông báo, Nhật ký kiểm toán, Bảo mật và Điều kiện nghiệm thu
- Gửi sự kiện hệ thống báo hiệu `LOAN_SUBMITTED`; ghi vết kiểm toán toàn bộ các điều khoản vay đã được "chụp" (snapshotted).
- **Điều kiện nghiệm thu (Acceptance Criteria):** Các điều khoản vay bị khóa cố định không thể sửa đổi; mở/refresh/back từ Preview không tạo Loan; fingerprint stale hoặc final validation fail không persist Loan không hợp lệ; Submit an toàn khi người dùng bấm thử lại (retry) và không tạo trùng lặp khoản vay, tài khoản hay sai sót trong gọi vốn.

## Thành phần phụ thuộc, Phạm vi và Các vấn đề cần quyết định
- Phụ thuộc vào các Giai đoạn: Kiểm tra điều kiện vay, Sản phẩm vay, Bản nháp và Xem trước lịch trả nợ.
- Đầu ra của giai đoạn này là một mã Khoản vay (Loan ID) và nhiệm vụ đẩy sang cho dịch vụ AI; giai đoạn tiếp theo là Chấm điểm bằng AI.
- **Vấn đề cần quyết định (Open Question):** Khung thời gian cho phép người vay hủy hồ sơ (cancel window) và chính sách xử lý trường hợp nộp trùng lặp (duplicate policy).
