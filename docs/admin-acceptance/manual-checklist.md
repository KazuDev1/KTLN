# Một lượt nghiệm thu thủ công Admin Portal

Ngày chuẩn bị: 11/10/2026. **Chưa có real staff session: mọi protected step hiện BLOCKED.** Build/tests và anonymous login smoke không thay thế kết quả bên dưới.

## Điều kiện đầu vào

1. Dùng startup instructions trong `final-handover.md`; backend read-only, đủ bốn startup-disabled logs; Mongo đúng database. Người dùng tự đăng nhập ADMIN hiện có. Không gửi password/token ra ngoài.
2. Muốn ghi nhận LIVE phải có Fineract được người vận hành phê duyệt khởi động an toàn và GET thật hoạt động. Nếu offline, ghi UNAVAILABLE/FAIL cho source, không chọn PASS LIVE.
3. Có một tài khoản EMPLOYEE hợp lệ để kiểm tra RBAC; hiện database chưa có EMPLOYEE active. Không tự cấp/reset credentials trong nghiệm thu.
4. Support/Draft/Mark Read writes chỉ chạy ở database test cô lập đã được chuẩn bị với real staff account và test records hợp lệ, tên `kltn_admin_acceptance_test_*`. Backend `test-metadata`; workers vẫn tắt. Không ghi thử trên dev.
5. Kiểm tra lần lượt ở desktop khoảng 1280px rồi tablet 768×1024; mỗi dòng ghi Actual/Evidence. Không thực hiện approve/disburse/repay/invest/refund/settle/OTP/SmartCA hoặc blockchain submit.

## A. Phiên đọc dev: một lần đi qua các màn hình

| # | Màn hình / URL | Thao tác và expected result | Actual |
|---|---|---|---|
| 1 | `/auth/login` | Người dùng đăng nhập credentials hiện có; network login/me thành công; reload giữ phiên/refresh hợp lệ. Anonymous `/dashboard` phải trở về login | BLOCKED real login; anonymous redirect PASS |
| 2 | `/dashboard` | KPI/source warnings; toàn bộ charts; 7/30/90/custom dates và khoảng không có dữ liệu; Action Queue; click từng operational card và back. Gross thiếu nguồn = UNAVAILABLE; không giả zero/LIVE | BLOCKED |
| 3 | `/borrowers`, `/investors`, detail `[id]` | Search/filter/page; Customer 360 các section loans/investments/payments/contracts/movements/activity; ID links đúng và dữ liệu nhạy cảm masked đúng quyền; capacity thiếu snapshot phải unavailable | BLOCKED |
| 4 | `/loan-applications` | Search/status/date/page, mở loan và back; filter không mất/chồng kết quả cũ; empty/loading/error | BLOCKED |
| 5 | `/loan-applications/[id]` | Overview/credit/funding/disbursement, tất cả evidence tabs; repayment installment status; ngày/VND/source evidence. Opening principal thiếu nguồn không được frontend tính hoặc đổi closing balance thành opening | BLOCKED |
| 6 | `/payments` | Date/status/loan/customer/search/page theo UI hỗ trợ; đối chiếu transaction/event/reference với lịch sử hiện hữu; không retry payment/payout | BLOCKED |
| 7 | `/support`, `/support/[id]` | Read-only search/type/status/assignee/page/detail/history; lỗi tải không hiện ticket cũ; nút Save bị khóa trong read-only. Ticket trống phải empty thật | BLOCKED |
| 8 | `/fineract/loan-products`, `/fineract/savings-products`, detail `[id]` | Catalog/filter/page/drill-down; whitelist/config/source timestamp; Fineract offline phải unavailable. Không thay product/financial policy | BLOCKED |
| 9 | `/documents` | Draft/history read; không có nút Publish giả hoạt động; giải thích publish/disable unavailable; Save bị khóa ở read-only | BLOCKED |
| 10 | `/sync-drift` | Refresh/page 10 records; link loan; source offline khác mismatch/unverified; `lastObserved` không phải lastSyncedAt. Không tự sync hoặc gán STALE khi thiếu nguồn | BLOCKED |
| 11 | `/notifications`, header bell | Tất cả/Đã đọc/Chưa đọc/page; bounded warning/count; entity navigation; Mark Read bị khóa trong read-only | BLOCKED |
| 12 | `/roles`, `/users`, `/audit-logs` | Catalog/matrix tĩnh khớp permission; EMPLOYEE không thấy/quyền gọi admin configuration; anonymous/user token bị từ chối qua API thật. Không nâng quyền hoặc tạo account để lấy kết quả PASS | BLOCKED |
| 13 | `/reports` | Đủ 8 report types; date/status/custom/empty; CSV và XLSX tải/mở được, totals/filters/source metadata đúng; text bắt đầu =,+,-,@ không trở thành formula. File export một phần/lỗi không được coi thành công | BLOCKED |
| 14 | `/jobs` | Loading/error/history empty; acceptance startup-disabled banner; không suy idle/enabled thực từ không có observed run. Mở/refresh không chạy job | BLOCKED |
| 15 | `/policy-history` | Chỉ persisted versions/loan snapshots; date/source rõ; thiếu history không dựng timeline | BLOCKED |
| 16 | `/blockchain` | Local references UNVERIFIED; limited application-evidence read không được coi contract/finality verification; gateway disabled = unavailable; không submit transaction | BLOCKED |
| 17 | Các trang trên ở tablet | Sidebar/menu/modal/table scroll/card/charts/filter/search/page; không mất button hoặc overflow toàn trang; keyboard focus/labels/disabled states rõ | BLOCKED protected; login 768×1024 PASS |
| 18 | Error/empty/unavailable/stale | Dùng filter không có dữ liệu; provider đang offline; kiểm tra retry sau API mất kết nối an toàn. Empty khác source error; timestamp/source warnings rõ; không giả stale classification khi chưa có dữ liệu | BLOCKED |
| 19 | Console/network/financial source | Đọc lỗi theo từng route; không log token; financial GETs có auth thật, không phát sinh nghiệp vụ. Đối chiếu authoritative gross/net/outstanding/repayment/payout/compensation/fee/reversal; đánh dấu LOCAL/LIVE/UNAVAILABLE từng metric | BLOCKED LIVE; Fineract hiện FAIL |

## B. Tiếp tục checklist trên test DB cô lập: metadata

Logout phiên dev; dừng backend dev nghiệm thu; chuyển sang backend `test-metadata` với database test đã được người dùng chuẩn bị, rồi đăng nhập staff thật của test DB. Xác nhận database name ở backend và startup workers disabled trước bước ghi. Không dùng fixture session.

| # | Thao tác | Expected / kiểm tra database | Actual |
|---|---|---|---|
| 20 | Tạo Support cho test customer/loan; search/detail; assign staff active; note và chuyển trạng thái kết thúc | Confirmation xuất hiện; ticket/version/history đúng; retry idempotent, stale version conflict; invalid assignee bị từ chối; không thay amount/schedule/movement/fee | BLOCKED manual; automated isolated Mongo PASS |
| 21 | Tạo/edit Draft Document, mở history, hai cửa sổ edit version cũ | Version/history được lưu, conflict không overwrite; không publish hoặc thay yêu cầu hồ sơ/policy đang hiệu lực | BLOCKED manual; automated isolated Mongo PASS |
| 22 | Mark Read notification, retry, đổi staff session | Acknowledgement theo staff; retry idempotent; read/unread/bell cập nhật; không xử lý issue tài chính khi mark read | BLOCKED manual; automated isolated Mongo PASS |
| 23 | Đối chiếu cuối / dọn phiên | Financial collections test không đổi do metadata actions; giữ history. Logout/dừng server nghiệm thu; không drop/reset/delete database test hoặc dev | BLOCKED |

## Tiêu chí kết thúc

Ghi kết quả từng dòng và lưu bằng chứng không chứa credentials/token. Real login phải PASS để nghiệm thu protected UI; Fineract live GET/authoritative evidence phải PASS để ghi financial LIVE. Các feature PARTIAL/UNAVAILABLE vẫn giữ nhãn đúng phạm vi; không đánh dấu hoàn thành tài chính hoặc Blockchain từ dữ liệu local/fixture.
