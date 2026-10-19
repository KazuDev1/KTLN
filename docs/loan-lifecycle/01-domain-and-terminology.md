# Thuật ngữ và Khái niệm (Domain and Terminology)

| Thuật ngữ | Định nghĩa | Hệ thống / Nguồn dữ liệu chính thức |
|---|---|---|
| Người vay (Borrower) | Người dùng đã hoàn tất xác thực danh tính và có nhu cầu vay vốn. | Được quản lý bởi hệ thống định danh người dùng trên nền tảng P2P; thông tin này được ánh xạ (mapping) sang Client trên Fineract. |
| Nhà đầu tư (Investor) | Người cung cấp nguồn vốn cho các khoản vay. | Hệ thống quản lý danh tính và đầu tư của nền tảng P2P. |
| Sản phẩm vay (Loan Product) | Khuôn mẫu định nghĩa các chính sách cốt lõi của một loại khoản vay, bao gồm hạn mức, kỳ hạn, lãi suất và các loại phí. | Các chính sách của nền tảng P2P. Việc lựa chọn lưu trữ Sản phẩm vay độc lập trên MongoDB hay ánh xạ trực tiếp từ Fineract vẫn là một vấn đề cần quyết định. |
| Hồ sơ vay (Loan Request) | Hồ sơ lưu trữ toàn bộ trạng thái và thông tin của khoản vay trong quá trình xử lý nghiệp vụ trên nền tảng. | MongoDB. |
| Tài khoản khoản vay (Loan Account) | Thực thể lưu trữ và xử lý các giao dịch tài chính chính thức của khoản vay. | Fineract. |
| Tiến độ gọi vốn (Funding Progress) | Quá trình và tiến độ huy động tiền từ các Nhà đầu tư cho một khoản vay cụ thể. | Trạng thái nghiệp vụ trên MongoDB. |
| Đã huy động đủ vốn (Fully Funded) | Trạng thái khi tổng số vốn đã được huy động bằng đúng với số tiền mà Người vay yêu cầu. Mặc dù đã đủ vốn, khoản vay ở giai đoạn này vẫn chưa được coi là đã giải ngân (disbursed). | MongoDB. |
| Điểm tín dụng (Internal Credit Score) | Điểm số đánh giá mức độ uy tín của hồ sơ để xác định xem Người vay có đủ điều kiện vay hay không. | Dựa trên chính sách đánh giá của nền tảng P2P. |
| Điểm rủi ro AI (AI Risk Score) | Kết quả do mô hình Trí tuệ nhân tạo đánh giá, bao gồm xác suất vỡ nợ (PD), mức độ rủi ro, khuyến nghị và phiên bản mô hình được sử dụng. | Kết quả trả về từ dịch vụ AI và được ghi nhận lại (snapshot) trên hệ thống. |
| Nhóm nợ / Số ngày quá hạn (Debt Group / DPD) | Nhóm nợ và số ngày quá hạn thanh toán (Days Past Due). | Dữ liệu tài chính được quản lý bởi Fineract. |
| Lịch trả nợ dự kiến (Repayment Preview) | Bản dự tính chi tiết về các kỳ trả nợ, được cung cấp cho Người vay xem trước khi chính thức nộp hồ sơ vay. | Tính toán và báo giá bởi hệ thống P2P. |
| Lịch trả nợ chính thức (Official Schedule) | Lịch trả nợ mang tính pháp lý và có hiệu lực thực thi đối với khoản vay. | Fineract. |
| Giải ngân (Disbursement) | Trạng thái khi hệ thống xác nhận rằng tiền đã được chuyển thành công cho Người vay. | Fineract. |
| Nghĩa vụ khoản vay | Tách dư nợ gốc, lãi trong hạn, lãi trên dư nợ gốc quá hạn, lãi chậm trả trên tiền lãi, phí trả nợ trước hạn và phí khác. Trường penalty của Fineract là nhóm kỹ thuật, không tự đồng nghĩa với phạt vi phạm. | Fineract và overdue ledger; chi tiết semantic tại API borrower. |
| Hợp đồng vay (Loan Contract) | Các điều khoản pháp lý và trạng thái ký kết của hợp đồng giữa các bên. | Dịch vụ cung cấp hợp đồng hoặc siêu dữ liệu (metadata) trên nền tảng P2P. |
| Tài khoản thanh toán / Tài khoản đảm bảo (Savings/Escrow) | Các tài khoản chuyên dụng để quản lý dòng tiền ra vào của nền tảng. | Fineract. |
| Thị trường (Marketplace) | Nơi các khoản vay được đăng tải công khai để Nhà đầu tư có thể xem và tham gia gọi vốn. | Nền tảng P2P. |

Chuẩn thuật ngữ hiện hành: [KLTN terminology](../terminology-standard.md). Các tên technical legacy được giữ để đọc dữ liệu lịch sử.
