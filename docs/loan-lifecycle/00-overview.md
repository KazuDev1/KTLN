# Tổng quan (Overview)

Sản phẩm vay (Loan Product) đóng vai trò là một khuôn mẫu định nghĩa các chính sách chung (như hạn mức, lãi suất, kỳ hạn). Yêu cầu vay (Loan Request) là một hồ sơ lưu trữ toàn bộ quá trình xử lý khoản vay của người vay (Borrower) trên nền tảng cho vay ngang hàng (P2P). Trong khi đó, Tài khoản khoản vay (Loan Account) trên Fineract mới chính là thực thể đại diện cho khoản vay tài chính chính thức. Bất kỳ thay đổi nào đối với Sản phẩm vay sẽ không ảnh hưởng đến những hồ sơ vay đã được nộp trước đó. Nếu một hồ sơ vay bị từ chối, hệ thống sẽ không tạo Loan Account tương ứng trên Fineract.

Theo yêu cầu từ tài liệu gốc, hệ thống cần hỗ trợ định danh điện tử (eKYC), chấm điểm tín dụng bằng công nghệ Trí tuệ nhân tạo (AI), quy trình thẩm định, huy động vốn từ nhiều Nhà đầu tư (Investor), quản lý hợp đồng, giải ngân và theo dõi trả nợ qua hệ thống Fineract, cùng với cơ chế lưu vết kiểm toán (audit) bằng Blockchain. Tuy nhiên, ở phiên bản hiện tại, hệ thống chỉ mới hỗ trợ việc tạo hồ sơ vay ở trạng thái `SUBMITTED` với các thông tin cơ bản (số tiền, mục đích, kỳ hạn), chức năng gọi vốn nguyên tử cho các khoản vay đã được phê duyệt (`APPROVED`) hoặc đang gọi vốn (`FUNDING`), và tính năng xem trước lịch trả nợ (Repayment Preview) dựa trên dư nợ giảm dần. Dịch vụ AI hiện tại chỉ thực hiện việc đọc điểm tín dụng có sẵn. Quá trình tạo tự động Loan Account trên Fineract vẫn chưa được triển khai.

MongoDB chịu trách nhiệm quản lý trạng thái của quy trình nghiệp vụ (workflow), lưu trữ các dữ liệu được ghi nhận tại từng thời điểm (snapshot), theo dõi tiến độ gọi vốn, lưu trữ thông tin ánh xạ với các hệ thống khác, và cung cấp dữ liệu đọc cho ứng dụng. 

Ngược lại, Fineract là nguồn dữ liệu chính thức đối với các nghiệp vụ tài chính cốt lõi. Hệ thống này quản lý quá trình giải ngân, lịch trả nợ chính thức, dư nợ gốc, các giao dịch trả nợ, và toàn bộ giao dịch tài chính. 

Dịch vụ AI chịu trách nhiệm đánh giá rủi ro và trả về kết quả mô hình. 

Blockchain được sử dụng như một lớp lưu dấu vết kiểm toán đối với những sự kiện quan trọng, cung cấp bằng chứng minh bạch nhưng không có quyền quyết định hay khả năng hoàn tác (rollback) các giao dịch tiền tệ.
