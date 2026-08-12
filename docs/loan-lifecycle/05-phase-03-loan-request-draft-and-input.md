# Giai đoạn 3 — Tạo bản nháp và Nhập thông tin (Loan Request Draft and Input)

## Mục tiêu
Thu thập các thông tin đầu vào của Người vay (Borrower) thành một bản nháp có thể chỉnh sửa trước khi chính thức nộp hồ sơ vay (Submit).

## Tác nhân, Điều kiện trước khi thực hiện và Dữ liệu đầu vào
- **Tác nhân:** Người vay (Borrower).
- **Điều kiện:** Người vay đã vượt qua bước kiểm tra điều kiện vay (Eligibility) và đã chọn một Sản phẩm vay (Product).
- **Dữ liệu đầu vào:** Sản phẩm vay, số tiền vay, kỳ hạn, mức lãi suất yêu cầu, mục đích vay và thông tin tài khoản/ví nhận tiền (nếu có). Ngày dự kiến giải ngân là dữ liệu do Backend suy diễn theo business date, không phải dữ liệu client điều khiển.
- **Quyết định flow:** Mobile chỉ thu thập input và chuyển sang Preview. Không tạo Mongo Loan khi mở form, bấm xem dự toán, refresh Preview hoặc quay lại form. Bản ghi `DRAFT` chỉ được materialize sau khi Borrower bấm xác nhận nộp hồ sơ ở Preview.

## Quy tắc nghiệp vụ và Quy tắc kiểm tra dữ liệu
Hệ thống phải kiểm tra xem Sản phẩm vay có đang hoạt động hay không, số tiền và kỳ hạn nhập vào có nằm trong giới hạn cho phép của sản phẩm hay không. Mục đích vay phải được điền đầy đủ (hiện tại yêu cầu tối thiểu 5 ký tự). Nếu cần tài khoản nhận tiền, người dùng phải cung cấp tài khoản chính chủ; ngày giải ngân kế hoạch do Backend tự suy diễn và không yêu cầu client nhập.

Việc Người vay nhập thông tin lãi suất đang là một Vấn đề cần quyết định (Open Question). **Đề xuất cải tiến:** Hệ thống tự động tính toán (derivation) mức lãi suất dựa trên chính sách của Sản phẩm vay kết hợp với chính sách đánh giá rủi ro.

## Trạng thái, Dữ liệu và Hệ thống chịu trách nhiệm
Bản nháp (trạng thái `DRAFT`) được tạo khi thao tác Submit đã vượt qua revalidation và fingerprint Preview canonical. Bản ghi lưu trữ thông tin về sản phẩm và phiên bản chính sách, các thông tin đầu vào, thời điểm hệ thống báo giá, và thông tin tài khoản nhận tiền. Ở trạng thái này, hệ thống tuyệt đối không lưu các thông tin như trạng thái khoản vay do client tự gửi lên, điểm tín dụng, số tiền đã được giải ngân, hoặc các định danh tài khoản (IDs) trên Fineract. MongoDB là hệ thống chịu trách nhiệm lưu trữ và quản lý bản nháp này.

## Thành phần phụ thuộc và Trách nhiệm hệ thống
Backend chịu trách nhiệm kiểm tra tính hợp lệ của dữ liệu đầu vào. Mobile có nhiệm vụ cung cấp phản hồi trên giao diện (UX feedback) ngay lập tức cho người dùng. Dịch vụ quản lý Sản phẩm vay sẽ cung cấp thông tin về các điều khoản có hiệu lực tại thời điểm đó.

## Các trường hợp lỗi, Cơ chế khôi phục, Nhật ký kiểm toán và Bảo mật
Trong trường hợp sản phẩm vay đã bị vô hiệu hóa, báo giá đã hết hạn, tài khoản nhận tiền không hợp lệ, hoặc điều kiện vay của người dùng thay đổi, hệ thống vẫn giữ lại bản nháp nhưng sẽ chặn người dùng tiếp tục xem trước lịch trả nợ hoặc nộp hồ sơ. 

Mọi thay đổi trong vòng đời của bản nháp phải được lưu vết kiểm toán (audit) mà không làm lộ các dữ liệu tài khoản nhạy cảm. Người vay chỉ có quyền truy cập vào bản nháp của chính mình.

## Điều kiện nghiệm thu và Các vấn đề cần quyết định
- Hệ thống phải hiển thị thông báo lỗi rõ ràng và hướng dẫn người dùng sửa chữa đối với các trường dữ liệu không hợp lệ.
- Lãi suất không được phép thay đổi từ phía người dùng.
- Đầu ra của giai đoạn này là input hợp lệ để xem Preview; bản ghi `DRAFT` chỉ là kết quả của thao tác Submit sau Preview.
- **Vấn đề cần quyết định (Open Question):** Thời gian hết hạn của bản nháp, mô hình ví nhận tiền, và quy tắc áp dụng lãi suất.
