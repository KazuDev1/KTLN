# Hệ thống Thông báo và Sự kiện kiểm toán (Notifications and Audit Events)

## Hệ thống Thông báo (Notifications)
| Sự kiện | Người nhận | Mức độ quan trọng |
|---|---|---|
| `LOAN_SUBMITTED` (Hồ sơ đã được nộp) | Người vay | Bình thường |
| `AI_SCORING_COMPLETED` (Đã có điểm AI) | Người vay hoặc Nhân viên vận hành (Tùy chính sách) | Bình thường |
| `LOAN_FUNDING_STARTED` / `FULLY_FUNDED` (Bắt đầu gọi vốn / Đã huy động đủ vốn) | Người vay và các Nhà đầu tư liên quan | Bình thường |
| `LOAN_APPROVED` / `REJECTED` (Đã phê duyệt / Bị từ chối) | Người vay | Rất quan trọng (Critical) |
| `LOAN_READY_FOR_DISBURSEMENT` / `DISBURSED` (Sẵn sàng giải ngân / Đã giải ngân) | Người vay, các Nhà đầu tư | Rất quan trọng (Critical) |
| `LOAN_OVERDUE` / `REPAID` (Nợ quá hạn / Đã thanh toán xong) | Người vay, các Nhà đầu tư | Rất quan trọng (Critical) |

Nếu quá trình gửi thông báo gặp lỗi, hệ thống sẽ thực hiện gửi lại (retry); lỗi thông báo tuyệt đối không được phép làm đảo ngược (reverse) kết quả của một giao dịch tài chính thành công.

## Các Sự kiện kiểm toán (Audit events)
Hệ thống cần ghi nhận các sự kiện sau: `LOAN_CREATED`, `LOAN_TERMS_SNAPSHOTTED`, `AI_SCORE_RECORDED`, `FUND_RESERVED`, `INVESTMENT_CONFIRMED`, `LOAN_APPROVAL_DECISION`, `CONTRACT_SIGNED`, `FINERACT_LOAN_CREATED`, `DISBURSEMENT_REQUESTED` / `CONFIRMED`, `REPAYMENT_CONFIRMED`, `SETTLEMENT_CONFIRMED`.

Quy hoạch lưu trữ kiểm toán:
- **Cơ sở dữ liệu (DB audit):** Ghi lại tất cả các sự kiện có làm thay đổi trạng thái hệ thống.
- **Blockchain (Các sự kiện nên đưa lên):** Mã băm của hợp đồng, xác nhận đầu tư, xác nhận gọi vốn, xác nhận giải ngân, xác nhận trả nợ và xác nhận quyết toán tài khoản.
- **Nhật ký vận hành (Operational log):** Ghi lại các lịch sử thử lại (retry), quá thời gian chờ (timeout) và quá trình đối soát (reconciliation). 

Mỗi bản ghi kiểm toán bắt buộc phải chứa các thông tin: người thực hiện (actor), thời gian (time), mã tham chiếu tương quan hoặc khóa idempotency, trạng thái trước và sau khi thực hiện sự kiện, và lý do (nếu có) sau khi đã được làm sạch để tránh lộ dữ liệu nhạy cảm (sanitized reason).
