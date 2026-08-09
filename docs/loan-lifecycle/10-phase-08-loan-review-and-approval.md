# Giai đoạn 8 — Thẩm định và Phê duyệt (Loan Review and Approval)

## Mục tiêu
Cho phép các Nhân viên (Employee) hoặc Quản trị viên (Admin) có thẩm quyền thực hiện các quyết định PHÊ DUYỆT (APPROVE) hoặc TỪ CHỐI (REJECT) hồ sơ vay một cách minh bạch, có lưu lại trách nhiệm giải trình (accountable).

## Điều kiện trước khi thực hiện, Dữ liệu đầu vào và Quy tắc nghiệp vụ
Giao diện của Người thẩm định (Reviewer) sẽ hiển thị kết quả định danh (eKYC), điểm tín dụng nội bộ, kết quả từ hệ thống AI, lịch sử giao dịch, bản ghi tĩnh của hồ sơ (snapshot), bảng xem trước lịch trả nợ, tóm tắt tiến độ gọi vốn / ghép cặp, và trạng thái hợp đồng (nếu có). 

Quy tắc bắt buộc: Nếu từ chối hồ sơ, nhân viên phải nhập lý do từ chối. Người vay (Borrower) tuyệt đối không được phép tự phê duyệt khoản vay của chính mình. Kết quả đánh giá từ AI chỉ mang tính chất tham khảo (evidence), không phải là quyết định phê duyệt có tính pháp lý (authority).

## Trạng thái và Hệ thống chịu trách nhiệm
Hồ sơ chuyển từ trạng thái `CREDIT_ASSESSMENT` sang `APPROVED` hoặc `REJECTED`. Thứ tự thực hiện bước phê duyệt này trước hay sau khi gọi vốn hiện vẫn đang là một Vấn đề cần quyết định (unresolved). 

MongoDB là hệ thống chịu trách nhiệm lưu trữ quyết định phê duyệt và dấu vết kiểm toán của quy trình này. Phía Fineract, hành động phê duyệt (approval action) sẽ phụ thuộc vào chiến lược tạo tài khoản (provisioning strategy) sẽ được quyết định sau.

## Các trường hợp lỗi, Cơ chế khôi phục và Trách nhiệm hệ thống
Nếu điểm tín dụng, sản phẩm vay, hoặc chính sách đã trở nên lỗi thời (stale), hệ thống bắt buộc phải kiểm tra và xác thực lại (revalidation) trước khi cho phép phê duyệt. Nếu có lỗi xung đột dữ liệu (conflict) hoặc hồ sơ đã được duyệt trước đó, hệ thống sẽ từ chối thao tác và trả về trạng thái hiện tại của khoản vay. 

Backend chịu trách nhiệm kiểm tra quyền hạn của người gọi API và lưu lại thông tin về người thực hiện, thời gian, cùng lý do quyết định. Giao diện của Mobile đối với chức năng Thẩm định chỉ hiển thị dữ liệu ở chế độ chỉ đọc (read-only), ngoại trừ các nút thao tác đưa ra quyết định duyệt/từ chối.

## Thông báo, Nhật ký kiểm toán, Bảo mật và Điều kiện nghiệm thu
- Gửi thông báo khi khoản vay được phê duyệt hoặc bị từ chối.
- Hệ thống phải lưu vết kiểm toán (audit) bao gồm ID người thẩm định, các phiên bản bằng chứng (evidence versions) được sử dụng để ra quyết định, lý do, và trạng thái của khoản vay ngay trước thời điểm phê duyệt. Việc lưu mã băm (hash) của sự kiện phê duyệt lên Blockchain là một đề xuất khả thi, nhưng đây không phải là một thao tác ghi bắt buộc có tính chất chặn (blocking write).
- **Điều kiện nghiệm thu:** Không cho phép tài khoản thiếu thẩm quyền thực hiện phê duyệt; lý do từ chối là trường dữ liệu bắt buộc; hồ sơ đã bị hủy (CANCELLED) thì tuyệt đối không được phép duyệt lại.

## Thành phần phụ thuộc và Các vấn đề cần quyết định
- Phụ thuộc vào kết quả của Giai đoạn Chấm điểm AI.
- Đầu ra của giai đoạn này là một quyết định phê duyệt hoặc từ chối chính thức.
- **Vấn đề cần quyết định (Open Question):** Quyết định xem bước phê duyệt sẽ diễn ra trước hay sau bước gọi vốn; thời điểm khởi tạo tài khoản trên Fineract.
