# Chỉ mục Admin Workspace

Ngày 11/10/2026. Không chạy migration hoặc tạo chỉ mục trên database dev trong lượt này.

`environment.json` xác nhận ba collection mới chưa tồn tại trong `p2p_lending`. Native collections được tạo khi staff thực hiện mutation hợp lệ đầu tiên. Không thêm Mongoose model để tự tạo collection/index lúc startup.

## Chỉ mục có hiệu lực trong code

- `_id` của support là SHA-256 từ staff ID + request key: uniqueness/idempotency do chỉ mục mặc định MongoDB bảo đảm.
- `_id` của document draft là UUID; lookup, history và compare-and-set theo `_id` + version.
- `_id` của acknowledgement là SHA-256 từ staff ID + issue evidence: hai lần mark-read không tạo hai bản ghi.
- Các truy vấn danh sách có server pagination, giới hạn 100 records và `maxTimeMS: 5000`; Sync Drift chỉ đọc tối đa 10 khoản vay trên một trang.

## Chỉ mục bổ sung trước khi vận hành với lượng hồ sơ lớn

| Collection | Keys | Unique | Mục đích |
|---|---|---|---|
| admin_support_requests | status: 1, createdAt: -1, _id: -1 | Không | Queue theo trạng thái |
| admin_support_requests | assigneeId: 1, status: 1, createdAt: -1, _id: -1 | Không | Phân công staff |
| admin_support_requests | type: 1, createdAt: -1, _id: -1 | Không | Tra cứu loại yêu cầu |
| admin_document_drafts | createdAt: -1, _id: -1 | Không | Danh mục draft |
| admin_notification_reads | actorId: 1, issueId: 1 | Không | Batch đọc acknowledgement |

Đây là kế hoạch chỉ mục additive, không phải migration đã chạy. Trước khi áp dụng: xác nhận đúng database; kiểm tra collection/index hiện có và quyền operator; đánh giá thời gian build và tải; chỉ dùng `createIndex`, không drop/rebuild/reset dữ liệu. Search subject hiện dùng regex được escape, không phải full-text search; cân nhắc search index riêng nếu khối lượng tăng. Không tạo unique index theo document code vì các draft/version cùng code có thể hợp lệ và runtime policy chưa xác định.

Không đổi hoặc tái tạo index các collection tiền tệ trong đợt mở rộng này.
