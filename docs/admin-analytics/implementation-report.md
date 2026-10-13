# Admin Dashboard & Analytics — báo cáo triển khai

Ngày kiểm tra: 11/10/2026. Phạm vi: implementation hiện tại của KLTN; không thay đổi quy tắc luân chuyển tiền. Báo cáo phân biệt đọc dữ liệu local thật với test sử dụng fixture.

## 1. Executive Summary

Đã triển khai backend và frontend cho Dashboard, 8 báo cáo, CSV/XLSX, action queue, giám sát 4 worker và lịch sử policy đã được lưu. Dashboard có 7 KPI chính, các KPI chi tiết, thẻ vận hành, 6 biểu đồ yêu cầu và biểu đồ AI risk cũ. Đã tích hợp bộ lọc drill-down vào Loan Applications/Payments và trạng thái kỳ trả nợ vào loan detail.

MongoDB local thật kết nối thành công. Các aggregate đã được đối chiếu bằng phép cộng BigInt độc lập trên record nguồn, đồng thời kiểm tra count và SHA-256 nội dung trước/sau; không có document thay đổi. Không gọi Fineract hoặc khởi chạy business worker trong quá trình kiểm tra.

Chưa thể xác nhận dư nợ live, lịch sử số dư, toàn bộ reversal/fee refund hoặc configuration drift vì thiếu dữ liệu nguồn. Những mục này giữ trạng thái UNAVAILABLE/STALE, không thay bằng số giả. Job history chỉ xuất hiện từ các lần worker chạy sau deployment.

## 2. Architecture Changes

Backend thêm `StaffAnalyticsService` đọc native Mongo theo collection whitelist, aggregate có giới hạn thời gian, xử lý lỗi từng section và số tiền Decimal128/string. Controller sử dụng guard staff, role và permission hiện có. DTO kiểm tra ngày, bucket, pagination và loại issue; không expose query Mongo tùy ý.

`JobMonitorModule` ghi execution observation riêng theo best effort; injection optional vào worker hiện có. Không thêm endpoint điều khiển job, không đổi lịch chạy, không ảnh hưởng kết quả giao dịch khi ghi monitoring thất bại. Log history chỉ lưu lỗi tổng quát, không lưu secret hoặc payload provider.

Admin dùng feature `analytics` riêng, API hiện có, URL filters, latest-request guard, Suspense cho useSearchParams và kiểm tra quyền. Số tiền chính xác được giữ bằng string/BigInt; Number chỉ dùng cho hình học biểu đồ, tooltip/bảng vẫn đọc giá trị gốc.

## 3. Dashboard Features

- Khoảng ngày hôm nay/7/30/90 ngày hoặc tùy chỉnh tối đa 366 ngày; timezone Asia/Ho_Chi_Minh; nhóm ngày/tuần/tháng; Refresh.
- KPI gross disbursement, platform fee, net disbursement, borrower repayment, investor interest paid, funding target, outstanding principal; mở rộng principal/interest/fee/penalty, payout và funding reserved/remaining.
- Thẻ borrower/investor/active/high-risk và các workflow review, eKYC, funding, disbursement reconciliation, refund, payout, overdue, DEFAULTED, exit, settlement.
- Action queue phân trang, loại issue, mã, số tiền và basis, priority, mốc workflow, aging; mốc không có bằng chứng giữ unknown.
- Biểu đồ applications, cashflow, lifecycle, overdue risk, funding pipeline, platform fees và AI risk. Bucket thời gian không phát sinh bằng 0; source lỗi hiển thị unavailable.
- Drill-down giữ period trên Reports; review chỉ gồm hồ sơ đã ký cần quyết định người duyệt. Audit activity chỉ hiện với SYSTEM_CONFIG_MANAGE, projection không chứa metadata nhạy cảm.

## 4. Financial Metric Dictionary

AVAILABLE nghĩa là có record local phù hợp tiêu chí, không phải xác nhận provider live. Selected period dùng ngày đầu 00:00 VN đến ngày sau ngày cuối, exclusive. Snapshot không áp dụng bộ lọc ngày như dòng tiền.

| KPI | Formula | Source | Time basis | Dedup rule | Status |
|---|---|---|---|---|---|
| Giải ngân gộp | Sum grossPrincipal, POSTED | platform_fee_transactions | postedAt | loanId | AVAILABLE local ledger |
| Phí nền tảng | Sum feeAmount, POSTED | platform_fee_transactions | postedAt | loanId | AVAILABLE; upstream reversals chưa xác minh |
| Người vay thực nhận | Sum amount, COMPLETED, BORROWER_DISBURSEMENT, VND | financial_movements | completedAt | idempotencyKey → id → _id | AVAILABLE |
| Thu nợ người vay | Sum amount, REPAYMENT COMPLETED, repaymentRefunded != true | payments | completedAt | fineractRepaymentTransactionId → event key | AVAILABLE |
| Gốc/lãi/phí/phạt thu | Sum trường principalAmount/interestAmount/feeAmount/penaltyAmount riêng | payments | completedAt | repayment key | AVAILABLE nếu trường hợp lệ; không suy luận residual |
| Investor payout | Sum amount, INVESTOR_RETURN COMPLETED | payments | completedAt | event key; không dùng borrower transaction chung | AVAILABLE |
| Investor principal/interest | Sum principalAmount/interestAmount riêng | payments | completedAt | event key | AVAILABLE |
| Funding target/funded/reserved | Sum amount/fundedAmount/reservedFundingAmount của FUNDING VND | loans | current snapshot | loan record | AVAILABLE |
| Funding remaining | Sum max(target − funded, 0); reserved tách riêng | loans | current snapshot | loan record | AVAILABLE |
| Dư nợ hiện tại | Authoritative principal balance có bằng chứng freshness | loans / Fineract | current snapshot | loan | UNAVAILABLE nếu có servicing loan nhưng thiếu per-loan sync timestamp; 0 khi không có servicing loan |
| Stored overdue principal | Stored outstandingPrincipal theo nhóm ngày overdue | loans | current snapshot | loan | STALE; không cộng cumulative OverdueLedger |
| Phí phạt chưa thu | Cần authoritative balance có freshness | chưa đủ nguồn | current snapshot | — | UNAVAILABLE |

Payments/fee ledger legacy không có currency đầy đủ; convention VND được ghi rõ. Các phí khác chưa xác nhận người nhận không được gán thành doanh thu nền tảng. Record retry trùng key chọn deterministic `_id` đầu; xung đột amount trên cùng key cần reconciliation nguồn, chưa có cơ chế phát hiện xung đột toàn diện trong lần triển khai này.

## 5. API Inventory

Prefix `/api/v1/staff/analytics`. Staff ADMIN/EMPLOYEE; sử dụng authentication và permission guard hiện có.

| Method/path | Chức năng | Permission |
|---|---|---|
| GET overview | KPI, operations, charts, activity, metadata | FINANCIAL_DATA_READ; activity còn cần SYSTEM_CONFIG_MANAGE |
| GET queue | Action queue và aging | FINANCIAL_DATA_READ |
| GET reports/:kind | 8 báo cáo, phân trang | FINANCIAL_DATA_READ |
| GET reports/:kind/export | CSV toàn bộ filtered rows, streaming | FINANCIAL_DATA_READ; 6 exports/5 phút/user |
| GET jobs | Execution history/read-only | SYSTEM_CONFIG_MANAGE |
| GET policies | Persisted policy versions/snapshots | SYSTEM_CONFIG_MANAGE |

Query: from/to YYYY-MM-DD; bucket day/week/month; page >=1; limit 1–100; issueKind whitelist cho queue. CSV tối đa 50.000 dòng; vượt giới hạn trả lỗi trước export. Reports kind whitelist: loans, funding, repayments, investments, revenue, operations, disbursements, payouts.

Loan review list hiện có thêm repaymentStatus, reviewReadyOnly, overdueOnly và fundingDeadlineDays=3; toàn bộ chỉ phục vụ lọc đọc. Installment response thêm displayStatus, feesDue, penaltyDue từ servicing hiện có.

## 6. UI Changes

`/dashboard`: Dashboard mới, metadata nguồn và trạng thái dữ liệu. `/reports`: 8 loại báo cáo, pagination, CSV/XLSX. `/jobs`: trạng thái quan sát được, last success/failure và recent history. `/policy-history`: actual overdue versions và nhóm version snapshot quan sát trên loan.

Loan Applications đọc filter từ URL; Payments hỗ trợ URL type/status/search/page và khoảng ngày. Hai route dùng Suspense. Loan detail nhóm điều hướng hành động và hiển thị badge/icon trạng thái PAID/OVERDUE/PARTIALLY_PAID/DUE/UPCOMING; penaltyDue không tính lại ở frontend. Các flow hợp đồng, investor exit, settlement và borrower/investor hiện có vẫn dùng implementation cũ.

Sidebar thêm Reports, Jobs, Policy history theo permission; bổ sung labels EN/VI. Nội dung Analytics hiện có cả tiếng Việt và thuật ngữ tiếng Anh, chưa chuyển toàn bộ thành message catalog song ngữ.

## 7. Reports & Jobs Monitoring

Reports trả source, time basis, period, timezone, asOf và warnings. CSV BOM UTF-8, quoted cells và chống formula injection kể cả prefix control characters; XLSX gồm Metadata/Report, số tiền dạng string chính xác và sanitization. Export XLSX giới hạn 5.000 dòng, kiểm tra total/duplicate IDs giữa các trang và hủy khi phát hiện thay đổi; không cắt âm thầm. CSV không phải immutable snapshot và chỉ có giới hạn số dòng, không bảo đảm mọi update trong lúc export được phát hiện.

Investment primary contribution chỉ tính primary committed position; secondary không bị cộng lại thành capital mới. Operations report chỉ chứa issue có workflow timestamp trong period; toàn bộ backlog, kể cả unknown timestamp, ở Action Center.

4 worker quan sát: funding-lifecycle, loan-servicing, credit-scoring-recovery, auto-invest. Running chỉ biết trong process hiện tại; không quan sát được trả null/unknown. Enabled không có persisted source nên unknown. SUCCESS phản ánh worker cycle, không chứng minh mọi business item thành công. Không tạo lịch sử giả, không chạy worker để làm đầy bảng.

## 8. Tests

| Check | Command / cách chạy | Result |
|---|---|---|
| Backend TypeScript | npm run typecheck | PASS |
| Admin TypeScript | npx tsc --noEmit | PASS |
| Backend full regression | npm test -- --runInBand --silent | 91 suites PASS; 837 tests PASS; 25 skipped (Mongo opt-in + test đã skip) |
| Real Mongo + HTTP integration + installment | ANALYTICS_MONGO_TEST=1, load local env, Jest analytics và loan-installment-display | 3 suites, 45 tests PASS; database mới analytics_test_* |
| Admin analytics unit | npm run test:analytics | 3 PASS |
| Admin regression | npm run test:admin-remediation | 20 PASS |
| Financial architecture boundary | npm run architecture:check | PASS |
| Backend build | npm run build | PASS |
| Admin production build | npm run build | PASS; /dashboard,/reports,/jobs,/policy-history đều build |
| New backend analytics/monitor/helper lint | npx eslint các module mới và helper/tests | PASS, 0 errors/warnings |
| Affected admin lint | npx eslint feature analytics, routes mới và tracked TS/TSX đã sửa | PASS |
| Existing affected backend lint | node scripts/compare-admin-analytics-lint.cjs | Không PASS toàn bộ: lỗi nền tồn tại; 0 messages trên dòng implementation mới |
| Real local Mongo read | verify-admin-analytics.ts | REAL_MONGO_READ_PASS; 9 metric nguồn đối chiếu độc lập, 8 report/export khớp; count/hash không đổi |
| Browser | Computer Use, real isolated test Mongo + fixture authentication | Dashboard/Refresh/preset, Reports/empty, Jobs, Policy, CSV/XLSX; desktop 1440 và tablet 1024; fresh console 0 errors/warnings |
| Git whitespace | git diff --check | PASS |

Không dùng AppModule trong integration harness; không khởi tạo business workers. Mongo tests được giữ lại, không drop/delete. Full Jest bỏ qua Mongo theo mặc định; dòng riêng phía trên mới là bằng chứng chạy real Mongo.

Baseline lint: LoanService 1623 errors/49 warnings giữ nguyên; FundingLifecycle 307→306 errors/4 warnings; servicing sync 5→0; recovery 1→0; DTO 3→1. AppModule, StaffModule, AutoInvestWorker đều 0. Chi tiết trong lint-baseline-comparison.json; không suppress rules để che lỗi mới.

CSV/XLSX đã được download và mở bằng parser: repayment 1 dòng, amount string 1200000; XLSX 2 worksheets, 0 formula cells. Ảnh dashboard-ui-test.jpg là fixture UI, không phải dữ liệu production. Authentication fixture chỉ được bật bằng ANALYTICS_UI_TEST=1 trên loopback, không sửa cấu hình auth production. Các server kiểm thử đã dừng.

## 9. Data Accuracy Verification

Artifact verification.json ghi asOf, counts, source totals và kết quả so sánh. Local DB có loans=10, payments=21, investments=13, financial_movements=61, platform_fee_transactions=8, refund_items=0, audit_logs=315, job_execution_history=0.

Period 12/09–11/10/2026: gross 170.000.000 VND; platform fee 1.920.000; net disbursed 168.080.000; borrower repayment 174.000.000; principal collected 170.000.000; explicit interest collected 0; investor payout 174.000.000; explicit investor interest 0; funding target 46.000.000 ở 2 loan. Phần chênh 4.000.000 trong lịch sử chưa đủ classification; không gán thành interest/revenue. Dư nợ 0 do không có ACTIVE/OVERDUE trong dataset thật, không phải đã gọi provider để xác nhận mọi khoản.

Đọc raw record và cộng BigInt theo source/status/time/dedup độc lập với aggregate cho 9 KPI; mọi phép so sánh khớp. Investments, loans, refunds được kiểm tra đọc/pagination/source counts và fixture cases primary/secondary/funding. 8 report/export rows khớp. Hash nội dung và counts trước/sau đều không đổi. Script hiện fail khi phát hiện mismatch, không ghi PASS vô điều kiện.

Không xác minh live authoritative Fineract trong task này; không so sánh historical balance vì thiếu historical snapshots. Đã apply additive 7 index an toàn, bỏ qua index equivalent, không drop/TTL/reset/update record. Chỉ tạo collection job history rỗng nếu chưa có.

## 10. Changed Files

Danh sách trạng thái trước/sau trong git-safety.json; danh sách chi tiết các file implementation trong changed-files.txt.

Backend mới: analytics DTO/types/service/controller + 2 specs; job-monitor module/service; loan-installment-display helper/spec; scripts migrate indexes, verify, isolated UI harness và lint comparison. Backend sửa: package.json, AppModule, StaffModule, LoanService/read DTO và 4 worker monitor hooks.

Admin mới: feature analytics (API, format, filter, chart, queue, dashboard, reports, monitoring), routes reports/jobs/policy-history, analytics unit test. Admin sửa: package.json, dashboard route, loan-applications/payments Suspense, navigation, loan list/detail/API/types, payments-page và EN/VI labels.

Các thay đổi SmartCA/backend env/contracts/mobile đã có trước không thuộc implementation này. Không ghi đè hoặc chỉnh sửa các file baseline này.

## 11. Remaining Issues

1. Per-loan authoritative servicing timestamp và historical balance snapshot chưa được persist; dư nợ live/risk freshness chưa xác minh. Cần nguồn và thiết kế persistence trước khi mở rộng.
2. Fee ledger chưa có nguồn provider reversal/fee refund đầy đủ; other fees/residual chưa có recipient/classification đáng tin cậy. Không coi tổng đó là platform revenue.
3. Funding/credit/risk effective history và independent core policy snapshot còn thiếu; chỉ hiện các version đã lưu/loan snapshot quan sát được. Configuration drift unavailable.
4. Job history bắt đầu sau deployment; enabled và running ngoài process chưa có nguồn chuẩn. Không tái tạo lịch sử.
5. Backend legacy lint còn lỗi như bảng trên; không phải quality gate sạch toàn repository.
6. Browser dùng fixture identity + test DB; đăng nhập thực tế qua identity provider và full loan-detail modals chưa được smoke trên backend thường. Các guard thật được kiểm tra HTTP integration; flow hồi quy được Jest/admin tests kiểm tra.
7. Reports/export phản ánh dữ liệu hiện tại, chưa là snapshot accounting bất biến. Duplicate key với amount xung đột cần reconciliation upstream. Ops report không thể dựng mốc workflow chưa từng lưu.

Thao tác sử dụng: restart backend/admin theo lệnh phát triển hiện có và đăng nhập staff có FINANCIAL_DATA_READ; jobs/policy cần SYSTEM_CONFIG_MANAGE. Index đã được apply local; môi trường khác chạy `npx ts-node -r tsconfig-paths/register scripts/migrate-admin-analytics-indexes.ts` để dry-run rồi thêm `--apply`. Không cần seed/reset database. Khi muốn xác minh read-only chạy `npx ts-node -r tsconfig-paths/register scripts/verify-admin-analytics.ts --output=../docs/admin-analytics/verification.json` từ backend. Worker sẽ tự ghi observation khi hệ thống được vận hành bình thường; không chạy thủ công chỉ để có history.

## 12. Git Safety

Branch trước/sau: dev. Baseline có 16 tracked modified và 23 untracked entries; toàn bộ vẫn hiện diện sau implementation. Không có hash nội dung baseline ban đầu nên bằng chứng status không chứng minh byte identity; các file baseline không được edit trong task này.

Không commit/push, không đổi branch, không stash/reset/revert/clean. Legacy p2p-do-an status sạch sau kiểm tra, chỉ đọc. Database development không seed/drop/reset/xóa; index additive được apply riêng; test fixture dùng database tên mới và được giữ nguyên. Không hiển thị credentials/token/secret trong báo cáo.
