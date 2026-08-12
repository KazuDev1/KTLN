# Quyền sở hữu dữ liệu và Nguồn dữ liệu chính thức (Data Ownership and Source of Truth)

| Loại dữ liệu | Vai trò của MongoDB | Vai trò của Fineract | Vai trò của AI | Vai trò của Blockchain | Nguồn dữ liệu chính thức (Source of truth) |
|---|---|---|---|---|---|
| Hồ sơ Người dùng và eKYC | Lưu trữ trạng thái quy trình / Hồ sơ cá nhân | Lưu trữ thông tin ánh xạ (client mapping) | Không có | Có thể lưu mã băm (tùy chọn) | Hệ thống P2P / MongoDB |
| Quy trình nghiệp vụ Khoản vay và Bản ghi tĩnh (snapshot) | Quản lý chính (có) | Chỉ lưu mã tham chiếu | Dữ liệu đầu vào cho mô hình | Lưu mã băm sự kiện | MongoDB |
| Cấu hình tài chính của Sản phẩm vay | Chỉ lưu thông tin ánh xạ để đọc | Quản lý chính (có) | Không có | Không có | Vấn đề cần quyết định; Đề xuất chọn Fineract |
| Trạng thái và Tài khoản khoản vay (Loan Account) | Lưu thông tin ánh xạ và bộ đệm (cache) | Quản lý chính (có) | Không có | Lưu dấu vết kiểm toán | Fineract |
| Dư nợ / Lịch trả nợ / Lịch sử thanh toán | Lưu đệm để truy xuất nhanh (cache) | Quản lý chính (có) | Không có | Lưu dấu vết kiểm toán | Fineract |
| Điểm rủi ro AI và Xác suất vỡ nợ (PD) | Lưu bản ghi tĩnh (snapshot) | Không có | Nơi tính toán (có) | Có thể lưu mã băm (tùy chọn) | Dữ liệu AI được lưu trữ trên MongoDB |
| Tiến độ gọi vốn và Dữ liệu đặt chỗ tiền vốn | Quản lý chính (có) | Quyết toán dòng tiền (settlement) sau đó | Không có | Ghi nhận sự kiện | MongoDB |
| Siêu dữ liệu hợp đồng (Contract metadata) | Quản lý chính (có) | Không có | Không có | Lưu mã băm | Dịch vụ cung cấp hợp đồng hoặc MongoDB |
| Dấu vết kiểm toán (Audit hash) và Mã giao dịch | Lưu mã tham chiếu | Mã tham chiếu giao dịch tài chính | Không có | Quản lý chính (có) | Blockchain đóng vai trò là bằng chứng bất biến |

**Quy tắc cốt lõi:** MongoDB không bao giờ được phép biến thành một sổ cái tài chính (financial ledger) để cạnh tranh hay thay thế vai trò của Fineract.
