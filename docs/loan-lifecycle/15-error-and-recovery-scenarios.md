# Các trường hợp lỗi và Cơ chế khôi phục (Error and Recovery Scenarios)

| Nguyên nhân gây lỗi | Trạng thái/Hành vi dự kiến | Cơ chế xử lý / Hành động của vận hành viên | Rủi ro tài chính |
|---|---|---|---|
| Lỗi mã PIN hoặc dữ liệu KYC thay đổi | Chặn chức năng nộp hồ sơ vay (Submit) | Người dùng sửa lại các điều kiện bị thiếu và kiểm tra lại | Không có |
| Điểm tín dụng không đạt / Sản phẩm vay bị vô hiệu hóa | Giữ nguyên bản nháp, từ chối việc nộp hồ sơ | Người dùng chỉnh sửa thông tin hoặc chọn lại sản phẩm khác | Không có |
| Nộp hồ sơ nhiều lần cùng lúc (double submit) | Trả về kết quả của Khoản vay đã tạo trước đó | Hệ thống sử dụng khóa idempotency để kiểm soát | Trùng lặp luồng xử lý nếu không có idempotency |
| Dịch vụ AI quá hạn (timeout) hoặc trả về kết quả lỗi | Trạng thái chờ xử lý AI (`AI_PENDING` / `RETRY_REQUIRED`) | Tự động thử lại dựa trên phiên bản hồ sơ hoặc nhân viên thẩm định can thiệp thủ công | Không có rủi ro mất mát dữ liệu |
| Gọi vốn được một phần hoặc gọi vốn lố | Chuyển trạng thái `FUNDING` / Từ chối phần tiền bị lố | Xử lý thử lại một cách toàn vẹn (atomic retry) | Xảy ra sai lệch về vốn nếu không xử lý nguyên tử |
| Quản trị viên từ chối hồ sơ | Trạng thái `REJECTED`, hệ thống giải phóng toàn bộ số tiền đã đặt chỗ của nhà đầu tư | Cần ghi nhận lý do từ chối và dấu vết kiểm toán | Tồn đọng tiền vốn đã đặt chỗ nếu không giải phóng thành công |
| Fineract không khả dụng hoặc báo lỗi tài khoản đã tồn tại | Tuyệt đối không chuyển trạng thái `ACTIVE` | Thực hiện đối soát (reconcile) bằng mã `externalId` | Bị trùng lặp Tài khoản khoản vay trên Fineract |
| Giải ngân quá thời gian chờ (timeout) | Trạng thái không xác định, chưa ghi nhận giải ngân ở cơ sở dữ liệu nội bộ | Backend chủ động truy vấn kết quả từ Fineract | Giải ngân kép nếu không đối soát cẩn thận |
| Lỗi cập nhật MongoDB sau khi Fineract đã thực thi thành công | Đồng bộ dữ liệu bị treo (sync pending) | Hệ thống tự động thực hiện đối soát lại dữ liệu | Người dùng xem dữ liệu cũ (stale read model) |
| Lỗi ghi nhận Blockchain hoặc lỗi gửi thông báo | Giao dịch tài chính vẫn có hiệu lực và được giữ nguyên | Thử lại bất đồng bộ (async retry) sau đó | Chỉ ảnh hưởng đến nhật ký kiểm toán hoặc trải nghiệm người dùng (UX) |

**Lưu ý quan trọng:** Các thông báo lỗi trả về cho người dùng (User messages) phải ghi rõ liệu việc thử lại có an toàn không, giao dịch đang chờ xử lý hay yêu cầu phải gọi hỗ trợ khách hàng; tuyệt đối không được để lộ các thông tin bảo mật hay lỗi kỹ thuật chi tiết của hệ thống nguồn (provider secrets).
