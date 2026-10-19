# Final Financial Audit & Targeted Fix — 11/10/2026

Đây là kết quả audit sau implementation đầu tiên. Kết luận cũ về gross disbursement AVAILABLE và residual chưa phân loại đã được thay thế bằng kết luận bên dưới. Không coi kiểm tra local ledger là chứng minh Fineract live.

## 1. Financial metric audit

| Hạng mục | Kết quả | Evidence / giới hạn |
|---|---|---|
| Borrower repayment 174.000.000 | PASS — LOCAL | Record COMPLETED, canonical dedup, phép cộng BigInt độc lập |
| Principal collected 170.000.000 | PASS — LOCAL | Breakdown principalAmount |
| Contractual interest collected 0 | PASS — LOCAL | interestAmount; không cộng compensation |
| Early settlement fee collected 4.000.000 | PASS — LOCAL, mapping đã sửa | Trường earlySettlementFeeAmount + payoff snapshots |
| Investor payout 174.000.000 | PASS — LOCAL | 13 payout records; tách khỏi borrower repayment |
| Investor principal 170.000.000 / interest 0 | PASS — LOCAL | Explicit persisted fields |
| Investor compensation 4.000.000 | PASS — LOCAL, mapping đã sửa | Payout earlySettlementFeeAmount, allocations và borrowerRepaymentId |
| Net borrower disbursement 168.080.000 | PASS — LOCAL | 8 BORROWER_DISBURSEMENT movements COMPLETED VND |
| Origination fee ledger 1.920.000 | PASS — LOCAL | POSTED ledger khớp fee movement; không phải total/net platform revenue |
| Gross authoritative disbursement | UNAVAILABLE | Fee ledger không phải authoritative event population; Fineract không kết nối được |
| Authoritative outstanding / overdue freshness | UNAVAILABLE / STALE | Không có per-loan authoritative sync timestamp |
| Provider reversals / origination fee refunds đầy đủ | UNAVAILABLE | Origination ledger không persist reversal/refund lifecycle đầy đủ |

Trước sửa: FAIL ở reporting mapping phần tất toán và hành vi silently-first trên duplicate amount conflict. Sau sửa: các ca tương ứng PASS trong test; không có sửa dữ liệu.

## 2. Root cause chênh lệch 4 triệu

| LoanId | Repayment ID | Persisted Fineract ref | Early fee / compensation VND |
|---|---|---|---:|
| loan_01m43cbg8rxbbf47qxejnpfzy2 | pay_01m43cwtwary33gnbgxz6be488 | 1817 | 1.000.000 |
| loan_01m48hs1yjcsfmcmd5b0yb0nv9 | pay_01m48hwj4c16rfn6e7sd71rnst | 1827 | 1.000.000 |
| loan_01m48k6dy8zywqyp33cr709fhv | pay_01m48kr1esceeyay83ev2jz6m6 | 1842 | 1.500.000 |
| loan_01m48mxsmd74ks6ndk2zabxm1t | pay_01m48n0pe94bn866x3dzfqqz78 | 1847 | 500.000 |
| **Tổng** | | | **4.000.000** |

8 borrower repayments là FULL_PAYOFF. 4 giao dịch còn lại có early fee 0. Mỗi snapshot ghi investorEarlySettlementPool bằng early fee và platformEarlySettlementShare=0. Payouts liên kết qua borrowerRepaymentId; sum compensation theo từng repayment khớp snapshot. Repayment 1842 trả compensation 1.000.000 + 250.000 + 250.000 cho 3 investment, không phải payout retry.

Equation local: repayment 174M = principal 170M + early fee 4M; investor payout 174M = principal 170M + compensation 4M. Residual sau các trường amount breakdown là 0 cho cả 8 repayment. Đây là reporting mapping thiếu field, không có bằng chứng thiếu interest hoặc cần sửa historical data. Không gán 4M thành interest, penalty hoặc platform revenue.

Code hiện có ghi early fee ở LoanService:5793 và loại phần đó khỏi provider repayment amount ở :5829. Allocator hiện có phân bổ investorEarlySettlementPool ở investor-repayment-allocation.service.ts:251 và lưu compensation vào payout earlySettlementFeeAmount ở :557. Các file nghiệp vụ này chỉ đọc, không sửa.

Event keys, financialMovementId, các payout IDs và snapshot components nằm trong `final-financial-source-audit.json → findings.residualTrace`. Các ref 1817/1827/1842/1847 là ref đã persist local; chưa xác minh live provider transaction trong lượt này.

## 3. Gross source validation

PlatformFeeSettlementService chỉ ghi POSTED sau borrower transfer và fee transfer thành công. Catch sau partial transfer ghi RECONCILIATION_REQUIRED; vì vậy có thể có borrower đã nhận tiền nhưng ledger chưa POSTED. Code return sớm nếu ledger đã POSTED, không xác minh lại core/reversal mỗi lần đọc. Timestamp postedAt cũng là thời điểm settlement, không phải authoritative disbursement date.

Schema và index thật đều unique loanId/idempotencyKey: mô hình hiện tại có một origination ledger/loan. Dedup loanId phù hợp ledger hiện tại, nhưng không chứng minh completeness của disbursement events hoặc mô hình multi-tranche tương lai.

Dataset thật: 8 POSTED ledger, 8 completed borrower movements, 8 completed fee movements. Amount của loan/gross/net/fee khớp cho từng loan; không thấy POSTED fee nhưng borrower movement thất bại, hoặc completed borrower movement thiếu fee ledger. Loan local có DISBURSED/COMPLETED, tổng principal context 170M. Kết luận chỉ LOCAL_RECONCILED.

8 GET đọc Fineract thất bại ECONNREFUSED tại endpoint cấu hình 127.0.0.1:8082; Docker không có Fineract container running. Gross metric đã đổi thành null/UNAVAILABLE, không tiếp tục dùng sum fee grossPrincipal làm số giải ngân xác nhận. Để bật metric cần authoritative disbursement event read model, không chỉ đổi URL hoặc bật service.

## 4. Reversal / dedup findings

- Dữ liệu thật không có duplicate payment idempotencyKey, duplicate repayment provider ref, duplicate payout transfer ref hay duplicate movement key trong các nhóm audit; không có persisted REVERSED/REFUNDED ở payments/movements.
- Có 7 INVESTOR_REQUEST_PLATFORM_FEE movements tổng 1.050.000 và 4 INVESTOR_REQUEST_PLATFORM_FEE_BORROWER_REFUND tổng 1.050.000. Đây là loại nghiệp vụ khác origination fee; không trừ chúng khỏi 1.920.000 hoặc coi thành doanh thu khác.
- Pipeline mới xét lifecycle trước period/status: reversal hoặc repaymentRefunded ở retry khác, kể cả ngoài period, vô hiệu completed event tương ứng.
- Cùng client/event key hoặc canonical provider/movement key mà successful amount/breakdown/loan/investment khác nhau: metric UNAVAILABLE; report/export trả 400 reconciliation required, không lấy tùy ý $first.
- Payout dùng providerTransactionId rồi financialMovementId rồi event key; không dedup theo shared borrower Fineract repayment ref. Các investor khác nhau vẫn có payout riêng.
- Partial repayments khác canonical event vẫn được cộng riêng; failed retry không làm tăng số tiền. Secondary transfer vẫn không tính lại primary capital (test cũ được chạy lại).
- Test fee REFUNDED là defensive raw fixture; schema fee hiện tại chưa hỗ trợ lưu lịch sử đó. Không coi test này là bằng chứng origination refunds thật đã được persist.

## 5. API / backend / UI changes

Không thêm business endpoint. `/staff/analytics/overview` thêm earlySettlementCollected/investorCompensation và metadata gross unavailable. Dashboard hiển thị hai breakdown này cạnh KPI thu nợ/lãi investor và trong phần chi tiết.

Report payouts thêm earlySettlementFeeAmount và các ref đầu tư/payout. Report repayments thêm persisted Fineract/movement/event refs để audit. Đây là financial identifiers, không phải authentication tokens. Không expose raw provider payload/credentials.

Report kiểm tra conflict toàn bộ population trước pagination; CSV preflight reject conflict, kiểm tra marker từng row và row count cuối với preflight, abort download nếu source thay đổi. Export vẫn là current view, không phải immutable accounting snapshot; in-place edit không đổi count/identity có thể không phát hiện.

Financial pipelines có bounded maxTimeMS. Vì phải xét reversal ngoài period, chúng đọc lifecycle của candidate source trước time filtering; với dataset lớn cần đánh giá performance/index bằng dữ liệu đại diện, không thay đổi business flow để tối ưu.

## 6. Browser verification với staff auth thật

Admin production server thật đã mở, không dùng fixture authentication. `/dashboard` của phiên chưa đăng nhập chuyển đến `/auth/login`; ảnh `real-staff-auth-blocked.jpg` ghi trạng thái đó. Không submit password đoán, không tạo token giả.

Đã đọc `staff_users`: 1 ADMIN ACTIVE, passwordHash present; không có EMPLOYEE trong DB. Mật khẩu gốc không được lưu; STAFF_ADMIN_EMAIL/PASSWORD local chưa được cấu hình. Không thể lấy plaintext từ passwordHash để đăng nhập. Không reset hoặc thay hash.

| Bước real browser | Trạng thái |
|---|---|
| Mở Admin login và protected Dashboard redirect | VERIFIED — unauthenticated route behavior |
| Staff login thật | BLOCKED_BY_STAFF_CREDENTIALS |
| KPI/charts, filters 7/30/90, cards, Action Queue sau login | BLOCKED; không có phiên staff thật |
| Reports và CSV/XLSX qua browser thật | BLOCKED; không dùng kết quả fixture lượt trước thay thế |
| Jobs, Policy, Loan Detail/installment sau login | BLOCKED |
| ADMIN/EMPLOYEE/unauthorized end-to-end qua tài khoản thật | BLOCKED; HTTP guard test riêng dùng fixture principals |
| Empty/error/stale states trong browser đã login | BLOCKED; logic nguồn và error được test riêng |

Backend normal không được khởi động: funding expiry, servicing/recovery và auto-invest có startup/timer side effects, không có startup switch read-only hiện hữu. Khi chưa có credentials và provider, bật các worker không giúp xác minh mà có thể thay đổi dữ liệu trái yêu cầu. Không thay bootstrap/business worker trong task chỉ cho phép Analytics/tests. Server Admin đã được dừng sau kiểm tra.

## 7. Actual test results

| Check | Result |
|---|---|
| Backend npm run typecheck / npm run build | PASS |
| Admin npx tsc --noEmit / npm run build | PASS |
| Backend full Jest --runInBand --silent | 91 suites PASS, 837 tests PASS, 32 skipped |
| ANALYTICS_MONGO_TEST=1, Jest staff/analytics | 2 suites, 48 tests PASS; isolated Mongo, fixture principals cho guard tests |
| npx eslint backend staff/analytics | PASS |
| npx eslint DashboardOverview | PASS |
| Admin analytics unit / architecture boundary | 3 tests PASS / PASS |
| Native real local source audit | PASS read-only, 10 financial source sums đối chiếu độc lập, 8 report/export counts khớp |
| Real Fineract GET | FAIL_CONNECTIVITY — ECONNREFUSED; authoritative financial audit UNAVAILABLE |
| git diff --check | PASS |

Full Jest mặc định skip opt-in Mongo; chỉ dòng 48-test opt-in là bằng chứng chạy real Mongo. Không gọi các guard fixtures là real staff authentication. Test database tên mới analytics_test_* được giữ lại, không drop. Real DB không seed hoặc sửa transaction.

## 8. Remaining issues / freshness

Per-loan last sync timestamp không có trong schema đọc servicing; updatedAt/disbursement timestamps không được đổi tên thành sync evidence. Movement completedAt/lastAttemptAt là event/attempt evidence, không chứng minh last provider reconciliation. Fee POSTED là local settlement evidence, provider fee refunds/reversals còn thiếu. Investor compensation allocation được xác minh local; live provider transfer chưa đọc được.

Job observation collection rỗng: NOT_OBSERVED, không suy luận running=false/enabled=true. Overdue stored balances vẫn STALE; historical balance và policy drift vẫn UNAVAILABLE. Dataset không có ACTIVE/OVERDUE, nên local outstanding snapshot 0 không chứng minh live provider dư nợ 0.

Cần credentials hợp lệ của staff đang tồn tại (hoặc chủ tài khoản tự đăng nhập), Fineract service tại endpoint cấu hình, và môi trường backend không chạy worker có side effect trong buổi kiểm chứng. Không cần reset/seed data. Gross cần thêm nguồn authoritative read model trước khi chuyển AVAILABLE. Tổng/net platform revenue cần classification/refund/reconciliation scope đầy đủ.

## 9. Changed files

Chỉ sửa trong lượt audit:

- backend/src/modules/staff/analytics/staff-analytics.service.ts
- backend/src/modules/staff/analytics/staff-analytics.controller.ts
- backend/src/modules/staff/analytics/analytics.spec.ts
- backend/src/modules/staff/analytics/analytics-http.spec.ts
- backend/scripts/verify-admin-analytics.ts
- admin-portal/src/features/analytics/dashboard-overview.tsx

Thêm script audit-admin-financial-sources.ts và artifacts final-financial-source-audit.json, final-verification.json, final-git-safety.json, ảnh real-staff-auth-blocked.jpg, báo cáo này. Không sửa allocator, SmartCA, Smart OTP, investment/disbursement flow.

## 10. Git / database safety

Branch dev giữ nguyên; mọi status entries baseline còn hiện diện. Snapshot status trong final-git-safety.json; không có hash file baseline lúc bắt đầu nên không dùng status để khẳng định byte identity. Các thay đổi ngoài allowlist không được edit trong lượt này. Không commit/push/reset/revert/stash/clean. Legacy p2p-do-an status sạch, không sửa.

Audit đọc toàn bộ collection hiện có trong database thật để count/SHA-256 trước/sau; fingerprints không đổi. Verification KPI/report đọc riêng cũng không đổi count/hash. Không migration/index/seed/reset/drop/xóa data trong lượt này. Không khởi chạy business workers hoặc giao dịch để tạo thêm dữ liệu. Không in password/hash/token/secret.
