# Giai đoạn 7 — Gọi vốn và Ghép cặp (Funding and Matching)

## Mục tiêu
Thu hút và giữ an toàn nguồn vốn đầu tư từ các Nhà đầu tư (Investor) cho đến khi số vốn được huy động đạt đủ số tiền mà Người vay yêu cầu (requestedAmount).

## Quy tắc nghiệp vụ và Quy tắc kiểm tra dữ liệu
Hệ thống phải theo dõi các thông số: số tiền yêu cầu vay (requestedAmount), số tiền đã huy động được (fundedAmount), số tiền còn thiếu (remainingAmount), tiến độ gọi vốn (fundingProgress) và trạng thái gọi vốn (fundingStatus). 

Quy tắc bắt buộc: Tổng số tiền huy động không bao giờ được vượt quá số tiền yêu cầu vay. Nếu khoản vay mới huy động được một phần, trạng thái là `FUNDING`; khi huy động chính xác bằng tổng số tiền yêu cầu, trạng thái chuyển sang `FUNDED`. 

Ở phiên bản hiện tại, hệ thống sử dụng một giao dịch (transaction) trên MongoDB kết hợp với cập nhật có điều kiện (conditional update) để đảm bảo không xảy ra tình trạng gọi lố vốn (overfunding) đối với các khoản vay đang ở trạng thái `APPROVED` hoặc `FUNDING`.

## Trạng thái, Dữ liệu và Hệ thống chịu trách nhiệm
Theo quyết định `DECISION-001`, hệ thống đã chốt phương án "Phê duyệt trước, Gọi vốn sau", khoản vay sẽ đi theo luồng trạng thái: `APPROVED` -> `FUNDING` -> `FUNDED`. 

MongoDB là hệ thống chịu trách nhiệm lưu trữ và quản lý trạng thái của quá trình gọi vốn và dữ liệu thị trường (marketplace workflow). Trong khi đó, Fineract mới là nơi quản lý dòng tiền thật đã được quyết toán (settled money). Cần lưu ý rằng: Tiền vốn đang ở trạng thái "ghép cặp" (MATCHED) hoặc "đặt chỗ" (RESERVED) trên hệ thống P2P không có nghĩa là số tiền đó đã được "quyết toán" (SETTLED) hay "cam kết không thể hoàn ngang" (COMMITTED) trên tài khoản.

## Các trường hợp lỗi, Cơ chế khôi phục và Trách nhiệm hệ thống
Nếu có nhiều Nhà đầu tư cùng góp vốn vào một thời điểm (concurrent contribution) dẫn đến xung đột, hệ thống phải trả về một mã lỗi cho phép thử lại (retryable error); mọi khoản đóng góp vượt quá số tiền còn thiếu đều phải bị từ chối. 

Số tiền "đặt chỗ" của Nhà đầu tư phải được tự động giải phóng (release) nếu khoản vay bị từ chối, bị hủy bỏ, hoặc hết hạn gọi vốn. 

Backend có trách nhiệm kiểm soát việc cập nhật số tiền một cách toàn vẹn (atomic). Giao diện của Nhà đầu tư (Investor UI) sẽ hiển thị số tiền còn thiếu, không được tự ý lưu hay thay đổi trạng thái gốc của khoản vay. Thuật toán ghép cặp đầu tư (matching algorithm) nằm ngoài phạm vi tài liệu này.

## Thông báo, Nhật ký kiểm toán, Bảo mật và Điều kiện nghiệm thu
- Gửi thông báo khi bắt đầu gọi vốn và khi đã huy động đủ vốn (`fully funded`).
- Hệ thống phải lưu vết kiểm toán (audit) cho mỗi lượt đặt chỗ, mỗi giao dịch đóng góp và mỗi khi giải phóng vốn.
- Tại phiên bản API hiện tại, Nhà đầu tư phải có eKYC hợp lệ và xác thực bằng Smart OTP mới được phép đầu tư.
- **Điều kiện nghiệm thu:** Hệ thống xử lý đúng các trường hợp gọi được một phần vốn, gọi chính xác đủ số vốn; đảm bảo không xảy ra lỗi tranh chấp dữ liệu (race condition) gây lố vốn; và tự động giải phóng tiền đặt chỗ khi hồ sơ bị từ chối.

## Thành phần phụ thuộc và Các vấn đề cần quyết định
- Giai đoạn này phụ thuộc vào Quyết định `DECISION-001` (Thứ tự giữa Phê duyệt và Gọi vốn) và nguồn vốn có sẵn trên thị trường.
- Đầu ra của giai đoạn này là trạng thái `FUNDED`; giai đoạn tiếp theo là Thẩm định hoặc Ký hợp đồng (tùy theo thiết kế chốt).
- **Vấn đề cần quyết định (Open Question):** Lựa chọn giữa ghép cặp thủ công (manual) hay tự động (automatic), thời gian hết hạn gọi vốn, chính sách hủy hồ sơ, và thời điểm quyết toán dòng tiền.
