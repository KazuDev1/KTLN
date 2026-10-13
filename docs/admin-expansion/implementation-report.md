# KLTN Admin Portal Expansion — 11/10/2026

Đã triển khai code frontend/backend, API, permissions và tests cho các phần có thể thực hiện an toàn. Chưa nghiệm thu giao diện sau đăng nhập bằng staff thật. Không coi build, test principals hoặc provider stub là bằng chứng LIVE.

## A. Features Completed

| Feature | Frontend | Backend | Tests | Status |
|---|---|---|---|---|
| Borrower/Investor Customer 360 | Profile hiện có + financial summary + các tab liên quan phân trang/filter | Whitelist projections, masking, customer-scoped queries, ledger summary dùng reversal/dedup rules hiện có | Masking, scoped relations, legacy repayment/retry/reversal/conflict/primary investment | IMPLEMENTED LOCAL; balance/capacity LIVE UNAVAILABLE |
| Advanced Loan Detail | Giữ detail/schedule/funding/overdue hiện có; thêm payments/investors/contracts/documents/movements/activity | Read-only relations; bỏ gọi capacity có mutation trong staff GET | Relation GET không đổi loan; regression mapping/installment hiện có | IMPLEMENTED LOCAL; opening principal/core reconciliation còn thiếu nguồn |
| Support Center | List/search/type/status/assignee, create, detail, assignment/note/history | DTO, staff permissions, relationship validation, active assignee, idempotency, version CAS, immutable embedded history, age | Retry, conflict, concurrent update, transitions, permissions, no financial mutation, no-op | IMPLEMENTED; real staff UI BLOCKED |
| Loan/Savings Product Catalog | Catalog hiện có liên kết detail; read-only configuration và observedAt | Provider reads được giới hạn, whitelist DTO; không product CRUD | Product whitelist, provider failure, cancellation signal | IMPLEMENTED; LIVE BLOCKED do Fineract offline |
| Document Management | Draft create/edit và paginated audit history | DRAFT/version/CAS; publish endpoint fail-closed 503 | History/version conflict; publish unavailable | DRAFT IMPLEMENTED; effective publish/disable UNAVAILABLE |
| Sync Drift | Local/core observation table, pagination, source state, detail link | Max 10 loans/page, max 2 simultaneous core reads/process, 5s signal; stop batch after provider failure | Missing core, offline, vocabulary not inferred, cancellation | PARTIAL: loan observations; transaction/amount reconciliation UNAVAILABLE |
| Staff/Permissions | Staff UI hiện có + matrix từ API thật | Static catalog trùng staffPermissions/guards, thêm SUPPORT_MANAGE tách money permissions | ADMIN/EMPLOYEE/app principal HTTP guards; menu tests | IMPLEMENTED; real staff auth/RBAC acceptance BLOCKED |
| Notification Center | Bell, bounded unread count, read filter, entity link, mark-read, Dashboard links | Current Action Queue + active support; per-staff idempotent acknowledgements; dedup by evidence | Per staff, retry, inactive issue; no money action | IMPLEMENTED; không có historical notification log đầy đủ |
| Blockchain | Read-only persisted references + unavailable reason | Chỉ whitelist blockchainTxId/contract references | Không suy luận verification từ reference | UNAVAILABLE — thiếu trusted network read API |
| Dashboard integration | OPEN support count, notifications/sync links | Reuse Workspace APIs và Financial Analytics | Architecture + existing Dashboard tests | IMPLEMENTED LOCAL; authenticated UI BLOCKED |
| Navigation/UI consistency | Nhóm khách hàng/loans/investments/finance/support/reports/monitoring/config/staff; chỉ route thật có permission | Guards không bị bypass | Routes/menu/catalog parity; frontend lint/build | IMPLEMENTED; protected desktop/tablet acceptance BLOCKED |

Không ghi PASS toàn bộ feature khi nguồn hoặc nghiệm thu thực còn thiếu.

## B. Existing Features Reused

- Reuse staff authentication, PrincipalTypeGuard/RolesGuard/PermissionsGuard, static staff catalog và existing staff account management.
- Reuse Borrower/Investor Directory; credit profile, eKYC data, loan/investment summary; không gọi Fineract theo từng row directory.
- Reuse LoanReviewDetail: overview, borrower, assessment, funding/disbursement, repayment schedules và statuses, overdue projection, contracts/documents, persisted lifecycle timestamps.
- Reuse Financial Analytics, Action Queue, 8 Reports/CSV/XLSX, Jobs Monitoring, Policy History, settings và central Audit Logs. Không làm lại dashboard aggregations.
- Reuse Fineract product listing adapters và safe mappings; thêm optional AbortSignal cho ba GET reads, giữ tương thích caller cũ.
- Reuse theme, Card/Button/Input/Badge, ErrorState/TableSkeleton, pagination conventions, message catalogs và latest-request helper.
- Đã đọc source thật của legacy `admin_web`: LoanDetailDrawer, LoanTable, StatFilterCards, CustomerDetailPage, LoanSupportRequestsPage, DocumentTypesPage, SyncDriftPage, StaffPage, BlockchainExplorerPage; backend AdminProductService. Chỉ tham khảo cách tổ chức thông tin. Không sửa/chạy project cũ hoặc chép financial actions của project đó.

## C. New API Inventory

Prefix tất cả endpoint: `/api/v1/staff/workspace`. Yêu cầu principal STAFF và role ADMIN/EMPLOYEE. Các method cấu hình thêm permission SYSTEM_CONFIG_MANAGE; mutation Support thêm SUPPORT_MANAGE. Guards production hiện có vẫn được giữ nguyên.

| Method / path sau prefix | DTO / quyền | Business behavior |
|---|---|---|
| GET customers/:kind/:id | FINANCIAL_DATA_READ; kind borrower/investor | Masked customer metadata; không live balance |
| GET customers/:kind/:id/:section | ExpansionQueryDto; FINANCIAL_DATA_READ; activity cần SYSTEM_CONFIG_MANAGE | Customer-scoped loans/investments/payments/contracts/savings/transfers/settlements/activity hoặc financial-summary |
| GET loans/:id/:section | ExpansionQueryDto; FINANCIAL_DATA_READ; activity cần SYSTEM_CONFIG_MANAGE | Loan-scoped evidence; không GET mutation |
| GET products/:kind/:id | FINANCIAL_DATA_READ; kind loan-products/savings-products | Real-provider whitelist; mock không được coi real source |
| GET support | ExpansionQueryDto; FINANCIAL_DATA_READ | Server pagination/search/type/status/assignment; age; SLA unavailable |
| GET support/:id | FINANCIAL_DATA_READ | Ticket + allowed next statuses |
| POST support | CreateSupportDto; SUPPORT_MANAGE | Create metadata; requestKey bound to actor, validate customer/loan; rate limit |
| PATCH support/:id | UpdateSupportDto; SUPPORT_MANAGE | Version CAS; active assignee; transition/note; reject no-op; CLOSED immutable |
| GET support/:id/history | ExpansionQueryDto; FINANCIAL_DATA_READ | Paginated embedded immutable events |
| GET documents | ExpansionQueryDto; SYSTEM_CONFIG_MANAGE | Draft catalog; effective policy explicitly unavailable |
| POST documents | DocumentDraftDto; SYSTEM_CONFIG_MANAGE | Create draft, history version 1 |
| PATCH documents/:id | EditDocumentDraftDto; SYSTEM_CONFIG_MANAGE | Edit current DRAFT version, retain history |
| GET documents/:id/history | ExpansionQueryDto; SYSTEM_CONFIG_MANAGE | Paginated draft events |
| POST documents/:id/publish | SYSTEM_CONFIG_MANAGE | 503 DOCUMENT_POLICY_CONSUMER_UNAVAILABLE; no write |
| GET sync-drift | ExpansionQueryDto; SYSTEM_CONFIG_MANAGE | Bounded read-only loan/core observations; rate limit |
| GET notifications | ExpansionQueryDto; FINANCIAL_DATA_READ | Max 100 queue + 100 support issues observed; read/unread; scoped count/truncated |
| POST notifications/:id/read | FINANCIAL_DATA_READ | Per-staff acknowledgement only; idempotent; reject inactive issue |
| GET blockchain | ExpansionQueryDto; FINANCIAL_DATA_READ | References only; network verification unavailable |

Query validation: page 1–10000, limit 1–100; search/status/type/read constrained. Support subject/description được trim trước validate; unknown financial action fields bị từ chối. Mongo list/count có 5s maxTimeMS, không N+1 provider reads cho customer directory. Audit activity không trả arbitrary metadata/CCCD/secrets. Support history và document history ghi atomic cùng version, giới hạn 200 events/record; khi hết giới hạn thì reject, không xóa lịch sử. Chưa mirror embedded events vào central audit_logs.

Chỉ mục mặc định `_id` bảo đảm idempotency/lookup/CAS. Kế hoạch additive list indexes nằm trong `index-plan.md`; chưa chạy migration hay index creation trên dev.

## D. New UI Routes

Mới: `/support`, `/support/[id]`, `/documents`, `/sync-drift`, `/notifications`, `/blockchain`, `/fineract/loan-products/[id]`, `/fineract/savings-products/[id]`.

Mở rộng: `/borrowers/[id]`, `/investors/[id]`, `/loan-applications/[id]`, `/dashboard`, existing product catalogs, `/roles`, header/sidebar. Staff list `/users`, Reports, Jobs, Policy History được tái sử dụng.

Đã bỏ fallback eKYC giả có thông tin/ảnh CCCD minh họa: thiếu authorized image hiển thị message missing image. Browser smoke còn phát hiện login quảng bá `$8.4M`, risk `92` và status “Operational” hard-code. Đã thay số bằng dấu thiếu dữ liệu, thêm illustration notice và source “Unverified”; không để chúng giống số liệu hệ thống thật.

## E. Data Integrity

- Workspace mutations chỉ ghi metadata ticket/draft/read acknowledgement; không gọi payment, disbursement, refund, debt write-off, allocator, loan mutation, SmartCA, Smart OTP hoặc investment mutation.
- Draft không đổi requirements của application/approved/signed loan; không ghi đè MinIO object hay signed PDF. Publish/disable effective versions chưa khả dụng vì runtime chỉ hỗ trợ PURPOSE_SUPPORTING_DOCUMENT, chưa có consumer/snapshot/effective-date policy động.
- Staff Customer/Loan GET trước đây gọi operational borrowing-capacity service có reconcile reservation/core balance persistence. Đã bỏ lời gọi này riêng khỏi staff serializers. Trả capacity=null cho đến khi có authoritative read snapshot. Không sửa BorrowingCapacityService, credit algorithm hoặc các operational money flow calls.
- Customer summary dùng completed payments, canonical references, reversal/refund exclusion và conflicting-event unavailable theo Analytics hiện có. Historical payments không có currency sử dụng settlement convention VND hiện hữu; explicit non-VND bị loại. Investor primary capital dùng PRIMARY_COMMITTED_FILTER, không cộng secondary positions lần thứ hai. Interest và early-settlement compensation luôn riêng biệt.
- Không sử dụng platform fee ledger làm authoritative gross disbursement. Verifier local vẫn trả grossDisbursed UNAVAILABLE. Local net disbursement 168.080.000; repayments/payouts 174.000.000; principal 170.000.000; explicit interest 0; early settlement fee/compensation 4.000.000; platform origination fee 1.920.000. Đây là evidence LOCAL, không phải đối soát Fineract LIVE. Không sửa dữ liệu lịch sử để đạt các số này.
- Drift không coi timeout/offline là mismatch hoặc thiếu source là zero. Local/core status vocabulary chưa có canonical mapping thì UNVERIFIED. Blockchain reference không chứng minh network confirmation hay money settlement.
- ObservedAt là thời điểm GET thành công; không giả version/lastSyncedAt. AgeHours từ createdAt không phải SLA breach. Jobs không có history không được coi healthy.
- Các integration fixtures nằm trong database tên ngẫu nhiên `kltn_admin_workspace_test_*`, tách `p2p_lending`. 5 database test được giữ nguyên, không drop; danh sách trong `isolated-test-databases.json`. Không seed dev. Native workspace collections chưa tồn tại ở dev trong lần environment check.
- Read-only verifier đã ping và đọc `p2p_lending`: loans 10, payments 21, investments 13, movements 61, fee ledgers 8, audits 315, job history 0. Counts và document digests không đổi trong verifier (`local-integrity.json`). Không khởi động AppModule/backend workers để kiểm tra.

## F. Test Results

| Command / kiểm tra | Kết quả |
|---|---|
| Backend `npm run typecheck` | PASS |
| Backend `npm run build` | PASS |
| Backend `npx jest --runInBand --silent --json --outputFile=../docs/admin-expansion/backend-tests.json` | 93 suites PASS; 859 tests PASS; 59 skipped; 0 failed |
| `ADMIN_WORKSPACE_MONGO_TEST=1 npx jest src/modules/staff/expansion --runInBand --silent --json --outputFile=../docs/admin-expansion/workspace-tests.json` | 3 suites; 49 PASS, 0 skipped/failed. Có actual isolated MongoDB và actual controller/permission guards; test-principal middleware, provider stub; không phải real staff login/core connectivity |
| Admin `npx tsc --noEmit` | PASS |
| Admin `npm run build` | PASS, production routes compiled |
| Admin `npm run test:workspace` | 5 PASS: precision/missing values, links, existing route/message coverage, role menu, VI/EN catalog keys |
| Admin `npm run test:admin-remediation` | 20 PASS |
| Admin `npm run test:analytics` | 3 PASS |
| Admin `npm run architecture:check` | PASS |
| ESLint new Expansion/Analytics/diagnostic script | PASS, 0 errors/warnings |
| ESLint affected Admin files | PASS, 0 errors/warnings (`impacted-admin-lint.json`) |
| ESLint broad affected backend files | FAIL do diagnostics còn tồn tại: http-adapters 139 errors/1 warning, integration.types 1 error, directory 80 errors/2 warnings, LoanService 1622 errors/49 warnings. Không báo lint toàn backend PASS |
| HEAD comparison trên adapters/types/directory | Sau chỉnh formatting phần thêm mới, số lỗi adapters 139/types 1/directory 80 bằng HEAD. Artifact comparison trước sửa formatting giữ lịch sử 142/4; `adapter-lint.json` và impacted final có kết quả 139/1 |
| `git diff --check` | PASS; chỉ warning CRLF normalization, không whitespace errors |
| `verify-admin-analytics.ts --output=../docs/admin-expansion/local-integrity.json` | REAL_MONGO_READ_PASS; counts/digests unchanged trong verifier; financial source LOCAL |
| `verify-admin-workspace-environment.ts` | Mongo PASS; active ADMIN 1; EMPLOYEE 0; Fineract FAIL ECONNREFUSED; no writes |
| Browser production smoke `127.0.0.1:3012` | Support + Documents/Sync Drift/Notifications/Blockchain/Roles/Reports/Jobs/Policy History anonymous redirect về login; 0 observed console errors. Login desktop/tablet screenshot, tablet width=contentWidth=768 |
| Staff login thật, protected UI/filter/export/support clicks/responsive sau login | BLOCKED; chưa thực hiện, không ghi PASS |

59 skipped trong full Jest gồm 27 opt-in workspace integration tests (đã chạy riêng thành công) và 32 opt-in Analytics Mongo tests chưa chạy lại ở lượt này. Không cộng 49 workspace tests vào 859 như thể tất cả là test khác nhau. Các thông báo provider failure trong Jest là assertions của tests có stub, không chứng minh thao tác worker đã chạy trên dev.

Frontend tests là unit/helper/navigation tests và regression hiện có; chưa có automated component/browser interaction coverage đầy đủ cho toàn bộ protected workspace. Build và route smoke không thay thế acceptance sau staff login.

## G. Remaining Issues

### Bugs / verification gaps

- Broad backend lint chưa sạch, nhất là existing LoanService. Không sửa hàng loạt business code chỉ để xanh lint.
- Protected UI flows chưa được click/test trong real staff session; chưa xác minh CSV/XLSX download, filters, pagination, note workflow và responsive trong session đó. Checklist I giữ BLOCKED.

### Environment blockers

- Fineract real GET loanproducts không kết nối: `http://127.0.0.1:8082/fineract-provider/api/v1`, ECONNREFUSED. Port 8082 khớp Docker mapping 8082→8080; container fineract-dev-fineract-1 và mariadb đang Exited(255). Không kết luận URL path/authentication đúng khi service chưa trả response. Không tự start/reset container.
- Chưa có phiên staff login thật. Đã đọc database xác nhận active account; không đoán password, tạo JWT giả hoặc đổi passwordHash. Cần người dùng tự đăng nhập tài khoản hiện có.
- Backend bình thường có startup workers/recovery và development autoIndex. Không chạy AppModule trong lượt này; chưa triển khai safe full-backend acceptance bootstrap. Cần xác minh chế độ worker-disabled trước khi chạy nghiệm thu.
- MinIO container đang stopped; xem authorized stored images/documents cũng có thể bị chặn. Không tự start/thay storage.

### Missing data / supported boundaries

- Authoritative gross disbursement events; per-loan core outstanding/read snapshot; capacity snapshot; provider-side reversal/refund reconciliation; investor savings balances; per-record sync freshness chưa đủ.
- Core status mapping và transaction equivalence: Sync Drift hiện chỉ quan sát loan/read missing record, chưa xác minh amount/repayment/disbursement/savings/product drift đầy đủ.
- Opening outstanding per installment chưa có field trong existing staff schedule DTO đủ để hiển thị đúng. Không tự tính lại ở frontend.
- Dynamic document consumer, version effective date và immutable requirements snapshot: publish/disable future applications vẫn unavailable.
- Trusted blockchain read/verification API, network/block timestamp và finality evidence chưa có.
- Không có SLA policy nên không gán breach; chưa persisted drift/job events đầy đủ để notifications phản ánh mọi loại issue. Acknowledgements chỉ cho bounded current issues.

### Future improvements

- Safe operational bootstrap, component/E2E coverage sau khi có môi trường và real session; thêm additive indexes theo index-plan trước scale lớn.
- Read models phải persist provider ID, transaction type/status, amounts/components/currency, reversal link, immutable effective snapshot, core observedAt/lastSyncedAt, reconciliation outcome/evidence. Không backfill zero hoặc tạo tài chính giả.
- Outbox/projection central audit cho embedded Support/Document events; lưu event collection khi vượt giới hạn 200 thay vì xóa history; staff assignment selector từ minimal authorized directory.
- Product detail hiện safe field grid; có thể nhóm cấu hình sâu hơn khi có real provider payload để xác minh.

## H. Changed Files / Git safety

Branch giữ `dev`; không commit/push/reset/revert/stash, không xóa untracked. Baseline chứa 111 modified/untracked files lúc bắt đầu; tất cả còn tồn tại. 101 giữ nguyên SHA-256; 10 baseline files được mở rộng có chủ đích. Không coi toàn bộ `git diff` là changes của lượt này vì nhiều SmartCA/financial changes đã tồn tại trước.

Các baseline files được sửa tiếp: Admin package/navigation/loan-review-detail/sidebar VI/EN, existing DashboardOverview và AnalyticsService, integrations type contract, staff.module, LoanService (riêng staff GET capacity call). Baseline SmartCA provider/contract/mobile files giữ nguyên; optional signal additions không thay SmartCA declarations.

Các nhóm file của implementation này:

- Backend `src/modules/staff/expansion/`: controller, DTO, rules, service, unit/integration/read-only boundary specs.
- Backend permission constant, static staff permissions/catalog, directory masking/read-only boundary, safe product mapping; optional signal cho Fineract GET adapters; diagnostic script `scripts/verify-admin-workspace-environment.ts`.
- Admin `src/features/workspace/`: pages/panel/model/API/bell/matrix/product detail; các routes mới; workspace VI/EN catalogs; frontend workspace tests/script.
- Existing header/navigation/customer detail/loan detail/product catalog/roles/Dashboard integration; i18n registration/auth catalogs và login brand illustration correction.
- Documents/evidence trong `docs/admin-expansion/`: baseline, environment, Mongo verifier, tests/lint JSON, browser screenshots/smoke, Git safety, changed-file inventory, report/index plan/manual checklist.

Danh sách đường dẫn và phân loại baseline/current nằm trong `changed-files.json`; hashes/protection checks trong `git-safety.json`. Có sửa tiếp baseline file, nhưng không có baseline file mất. Không sửa reference project `p2p-do-an`, không đổi money flow/allocator/credit-capacity algorithm, không thay credential/config secrets. Không chạy migration/index trên dev. Server Admin smoke tạm đã dừng; browser viewport đã reset.

## I. ONE-SHOT MANUAL ACCEPTANCE CHECKLIST

Checklist duy nhất: `manual-acceptance.md`, đủ 19 màn hình, URL, bước, expected result, trạng thái BLOCKED và prerequisites. Sau khi chuẩn bị môi trường, người dùng tự đăng nhập và test toàn bộ một lần; không cần test từng wave.
