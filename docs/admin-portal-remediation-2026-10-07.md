# Admin Portal remediation — 2026-10-07

## Git checkpoint

Branch: `dev`. Checkpoint trước implementation: `28be0ee7ff174eef20a12ea43c35ee1dff656441` (`chore: checkpoint current KLTN development`), đã push lên `origin/dev` và kiểm tra hash remote. Không tạo checkpoint rỗng khi source đã sạch. Giữ nguyên 12 báo cáo/generated files untracked có từ trước; không đưa vào commit remediation.

## Kết quả theo scope

| Scope yêu cầu | Thay đổi và nguồn nghiệp vụ |
|---|---|
| 0–3: source of truth, credit/filter | `CreditScoreService.getActiveBands()` dùng policy persist và default domain; Staff directory và Loan Review dùng policy này. Rating canonical có 7 giá trị POOR → EXCELLENT, DTO từ chối A–E. Filter Mongo chạy trước count/skip/limit; mapper dùng cùng policy snapshot của query. Default seed giữ nguyên. |
| 4: capacity | Borrower detail và Loan Review nhận kết quả `BorrowingCapacityService`, hiển thị hạn mức từng khoản/tổng, exposure, reservation, số khoản, khả năng vay và lý do chặn. UI không tính lại. |
| 5: status | Shared loan status formatter, sửa nhãn ACTIVE/REPAID/SETTLED/FUNDED. Cancellation metadata FUNDING_EXPIRED hiển thị hết hạn gọi vốn; không thêm loan status EXPIRED. Legacy APPROVED/CLOSED vẫn có thể đọc. |
| 6: funding | `FundingLifecycleService.staffSummary()` cung cấp deadline, số ngày, tiền mục tiêu/đã gọi/còn lại, tỷ lệ, investor count và refund batch/progress. Giữ batch ID kể cả khi không tìm được record. UI nối extend/cancel/refund investment/retry funding/retry batch vào endpoint hiện có, có xác nhận, loading, single-flight và permission. Extend/cancel dùng FINANCIAL_ORCHESTRATION trên backend. Retry funding kiểm tra trạng thái trước requeue; không retry vị thế CANCELLED/TRANSFERRED hoặc loan đã kết thúc. |
| 7–9: overdue/default | Wording borrower charges đổi thành phí phạt/phí chậm trả trong UI và translations. Loan detail lấy servicing projection của domain, kèm nguồn FINERACT/STORED, ngày quá hạn, tier, defaultedAt, gốc/lãi đến hạn còn lại, phí phạt còn lại và stop flags. Projection trả null bình thường không bị ghi đè bằng stored overdue cũ. Hai stop flags vẫn configurable theo domain hiện tại, default domain giữ nguyên; UI giải thích việc tắt cờ cho phép accrual tiếp tục sau DEFAULTED. |
| 10–11: dashboard | Bỏ card số giả và fallback trend/risk giả. Query 7/30 ngày dùng UTC calendar range trước aggregate. Empty/single point giữ nguyên dữ liệu thật. KPI FUNDING/FUNDED/OVERDUE/DEFAULTED và trạng thái lifecycle lấy từ Mongo; ACTIVE không gộp FUNDING. |
| 12: disbursement | Giữ automatic-disbursement-v2 và guards hiện tại. Retry theo permission. Bỏ wrapper/settings frontend không còn caller cho manual approval và threshold giải ngân; sửa copy từng nói sẽ xuất hiện nút manual approve. Backend compatibility giữ nguyên. |
| 13–14: permissions | Đồng bộ FUNDING_REFUND_RETRY; gate retry giải ngân cả list/detail, investor return, exit/settlement reconciliation và funding operations. Settings menu và route dùng SYSTEM_CONFIG_MANAGE. Backend tiếp tục enforcement cuối cùng. |
| 15: settings loading/errors | Hook phân biệt LOADING/LOADED/ERROR; load fail có Retry và Save bị chặn. Các policy forms giữ value/saved null đến GET thành công, thêm retry và ref chống double-submit. Loan decision policy editor cũng chặn Save nếu GET lỗi hoặc payload threshold không hợp lệ. Audit/roles không đổi lỗi GET thành danh sách rỗng. |
| 16–17: auth | MFA/session/token TTL chưa nối runtime được đánh dấu Chưa hỗ trợ; không triển khai security nửa vời. Login không điền sẵn email/password. |
| 18: eKYC | Legacy user route gọi resolver staff: userId → eKYC profileId → canonical review route. Không dùng userId làm profileId. Không có profile thì báo rõ. Claim/decision có error handling và single-flight, giữ expectedVersion. |
| 19–20: races | Bounded sequential AI polling, backoff 1.5–10 giây, tối đa 40 attempts, stop terminal/error/timeout/unmount. Exit/settlement dùng latest request gate; selection clear detail/reason, response cũ bị bỏ, mutation đòi detail ID đúng selection. |
| 21–22: money/payment | Shared formatter phân biệt missing/invalid và zero thật. Cents formatting giữ missing. Fee/interest/total repayment thiếu snapshot không giả thành 0/gốc. Payment UI giữ breakdown gốc, lãi, phí phạt chưa phân loại, phí tất toán sớm theo API hiện có. Phí nền tảng của loan dùng accepted snapshot; không tạo breakdown mới nếu API chưa có. |
| 23: investment statuses | Filter/translation hỗ trợ TRANSFERRED/REFUND_PENDING/REFUND_RECONCILIATION/REFUNDED; backend DTO đã hỗ trợ các status domain này. Funding percentage được convert về number tại backend để tránh BSON Decimal128 object trên UI. |
| 24: contracts | signedCount dùng signedAt evidence thay vì status ACTIVE. APPLICATION/FUNDED scope vẫn rõ. Chưa có staff document view/download endpoint phù hợp; không expose borrower-only URL hoặc đường dẫn storage trực tiếp. |
| 25–26: formats | vi-VN money, currency VND/đ chuẩn hóa ₫; timestamp Asia/Ho_Chi_Minh, date-only giữ UTC calendar day. Áp dụng các financial/business views, directory, eKYC, audit, staff và storage dates. |
| 27–28: mutations | Financial actions có xác nhận/reason khi contract yêu cầu, permission, disabled/loading và ref lock. eKYC/policy/reset guard double-submit. Backend idempotency hiện có giữ nguyên; reset không được chạy trong remediation. |
| 29–30: fake/dead code | Bỏ các controls không có runtime thật khỏi general/security/auth/notifications/localization/organization/API/system/about. Storage settings chuyển tới inventory thật; density Chưa hỗ trợ. Export/import/restore bị disable; bỏ restore modal chết. Xóa duplicate settings-types.tsx, DataTable/StatusBadge và wrappers manual disbursement sau tìm caller. |
| 31: types | Không thêm any ở Admin vùng mới/sửa; oversight snapshots dùng unknown thay cho any, data contracts cho capacity/funding/servicing và canonical rating có type. |

## Regression coverage và kiểm tra

- Backend full Jest: **87 suites, 801 tests pass**. Có coverage policy override + filter/count/pagination, rating DTO canonical, funding cancellation/reservations/refund/null amounts, dashboard empty/single point/date ranges, user→profile eKYC resolution, retry funding trên loan/vị thế không hợp lệ.
- Admin remediation tests: **20 tests pass**. Bao gồm money null/invalid/zero, timezone/date-only, cancellation label, AI polling lifecycle và responses đảo thứ tự/selection/unmount.
- Backend và Admin TypeScript `--noEmit --incremental false`: pass.
- Admin ESLint `src`: pass, không lỗi/cảnh báo.
- Admin production build Next.js: pass; canonical và legacy eKYC routes có trong build.
- Financial boundary architecture check: pass.
- `git diff --check`: pass. Secret-pattern scan source thay đổi không phát hiện private key/AWS/GitHub/OpenAI token; không có .env trong changeset.

Hai test cũ từng fail trong audit được sửa fixture/expectation theo contract hiện tại: liveness gửi đúng 3 ảnh và assert provider nhận cả sequence; staff client mapper phải trả account number đã che, không khôi phục số đầy đủ.

## Giới hạn kiểm chứng

Tests dùng mocks/in-memory harness của repository. Không thực hiện payment/refund/disbursement/reset thật, không đổi dữ liệu database hoặc gọi provider để kiểm chứng luồng tiền. Chưa chạy browser E2E có đăng nhập staff; production build và tests không chứng minh hành vi live của Fineract/SmartCA/MinIO/AI. Những settings được ghi Chưa hỗ trợ vẫn chưa có runtime và không được báo thành công giả. Nếu Core Banking không truy cập được, servicing/repayment hiển thị nguồn stored/unavailable thay vì trình bày như đã đồng bộ.
