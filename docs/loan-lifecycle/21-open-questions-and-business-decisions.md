# Các Vấn đề cần quyết định và Quyết định nghiệp vụ (Open Questions and Business Decisions)

## QUYẾT ĐỊNH 001 (`DECISION-001`) - Phê duyệt khoản vay diễn ra trước hay sau khi Gọi vốn?
**Ngữ cảnh:** Trong các báo cáo hiện tại có xuất hiện cả hai trình tự.
**Tầm quan trọng:** Việc chốt luồng này sẽ quyết định cách hiển thị trên Marketplace, tính năng đặt chỗ nguồn vốn và thời điểm ký hợp đồng.
- **Phương án A:** Phê duyệt trước -> Gọi vốn sau. Ưu điểm: Nhà đầu tư được thấy mức độ rủi ro đã qua thẩm định; Nhược điểm: Quyết định phê duyệt có thể bị hết hạn.
- **Phương án B:** Gọi vốn trước -> Phê duyệt sau. Ưu điểm: Đánh giá được nhu cầu vốn trước khi tốn công thẩm định; Nhược điểm: Làm phức tạp hóa quy trình đặt chỗ vốn và hoàn vốn khi hồ sơ bị từ chối.
**Khuyến nghị:** ĐỀ XUẤT (PROPOSED) chọn Phương án A.
**Trạng thái:** ĐÃ QUYẾT ĐỊNH (DECIDED).

**Quyết định:** APPROVAL_BEFORE_FUNDING
**Luồng chuẩn:** `CREDIT_ASSESSMENT` -> `APPROVED` -> `FUNDING` -> `FUNDED`
**Lý do:** Nhà đầu tư chỉ giải ngân/chọn lựa các khoản vay đã được phê duyệt, giảm thiểu rủi ro hoàn vốn nếu khoản vay bị từ chối sau này.

## QUYẾT ĐỊNH 002 (`DECISION-002`) - Ánh xạ Số ngày quá hạn (DPD) sang Nhóm nợ
**Ngữ cảnh:** Để đánh giá điều kiện vay (Phase 01) và mức độ rủi ro, hệ thống cần ánh xạ số ngày quá hạn (Days Past Due - DPD) từ Fineract sang Nhóm nợ (1-5).
**Tầm quan trọng:** Bắt buộc đối với hệ thống chấm điểm và chặn vay (Phase 01).
**Trạng thái:** TEMPORARY_DEV_DECISION (Cần sự xác nhận của business owner trước khi triển khai Production).
**Quyết định tạm thời (DEV_DEBT_GROUP_POLICY):**
- Nhóm 1: 0 - 9 ngày
- Nhóm 2: 10 - 90 ngày
- Nhóm 3: 91 - 180 ngày
- Nhóm 4: 181 - 360 ngày
- Nhóm 5: > 360 ngày
**Lưu ý:** Nguồn DPD lấy từ Fineract. Ngày Business Date tạm thời dùng system date (local timezone). 

## Các Vấn đề cần quyết định khác (Remaining OPEN decisions)
| Vấn đề | Tầm quan trọng | Lựa chọn A / Lựa chọn B | Đề xuất |
|---|---|---|---|
| Thời điểm ký hợp đồng | Đảm bảo tính pháp lý | Trước khi gọi vốn / Sau khi gọi vốn | Quyết định cùng với `DECISION-001` |
| Thời điểm tạo Tài khoản Fineract | Quá trình duyệt / Giải ngân | Trước khi phê duyệt / Sau khi phê duyệt | Thực hiện sau khi đã thỏa mãn mọi điều kiện tiên quyết |
| Lãi suất | Định giá công bằng | Do người vay nhập / Hệ thống tự tính toán | Hệ thống tự tính toán (system-derived) |
| Quyền sở hữu cấu hình Sản phẩm | Tính toàn vẹn cấu hình tài chính | Quản lý trên MongoDB / Quản lý trên Fineract | Fineract làm chuẩn + MongoDB lưu ánh xạ để đọc |
| Công cụ xem trước Lịch trả nợ | Tính chính xác | Bộ tính toán nội bộ P2P / API của Fineract | Dùng Fineract nếu hệ thống này có hỗ trợ |
| Cho phép vay nhiều khoản cùng lúc | Quản lý rủi ro tín dụng | Cho phép / Giới hạn số lượng | Cần có chính sách rõ ràng |
| Lịch sử nợ nhóm 3 | Điều kiện vay | Cấm vĩnh viễn / Phạt theo thời gian | Cần chính sách cấm có thời hạn rõ ràng |
| Nguồn dữ liệu Nhóm nợ | Tính nhất quán | MongoDB / Fineract | Fineract |
| Hết hạn gọi vốn | Giải phóng vốn ứ đọng | Không bao giờ hết hạn / Có thời hạn | Bắt buộc phải có thời hạn |
| Khoản vay không huy động đủ vốn | Trải nghiệm người vay | Hủy hồ sơ / Giải ngân một phần | Cần có chính sách rõ ràng |
| Người vay tự hủy hồ sơ | Giải phóng nguồn vốn đặt chỗ | Cho phép / Hạn chế | Cần có chính sách rõ ràng |
| Thay đổi điều khoản sau khi đã duyệt | Tính toàn vẹn hợp đồng | Cho phép sửa / Bắt buộc hủy và nộp lại | Bắt buộc hủy và nộp lại (reject/resubmit) |
| Trạng thái hồ sơ hiển thị cho khách hàng | Trải nghiệm người dùng (UX) | Hiển thị trạng thái thô (raw) / Gộp thành các nhóm trạng thái | Cần xây dựng bảng ánh xạ trạng thái (mapping) |

**Lưu ý quan trọng:** Không có bất kỳ hạng mục nào được coi là ĐÃ CHỐT (DECIDED) cho đến khi người chịu trách nhiệm về chính sách (policy owner) chính thức xác nhận.
