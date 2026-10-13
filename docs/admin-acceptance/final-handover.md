# Nghiệm thu Admin Portal — 11/10/2026

## 1. Kết luận

Backend/Admin build thành công. API thật đã khởi động được trên MongoDB dev trong chế độ nghiệm thu chỉ đọc, không khởi chạy bốn financial workers hoặc disbursement recovery. Đây là phiên bản sẵn sàng cho kiểm tra chỉ đọc sau khi người dùng đăng nhập bằng tài khoản staff hiện có.

**Chưa đủ điều kiện nghiệm thu LIVE toàn bộ:** staff login thật BLOCKED; Fineract connectivity FAIL/ECONNREFUSED; MinIO stopped; Blockchain chưa cấu hình bật. Không dùng phiên fixture để thay thế kết quả browser thật.

Hai server kiểm tra tạm đã được dừng; không có container Docker nào được khởi động hoặc thay đổi trong lượt này.

## 2. Features hoàn thành và targeted fixes

- Thêm `ADMIN_ACCEPTANCE_MODE=off|read-only|test-metadata`. Mặc định `off` giữ hành vi thông thường; chế độ nghiệm thu bị từ chối ở production.
- Chặn startup Funding expiration, Loan servicing/disbursement recovery, Credit scoring recovery và Auto-invest trước khi tạo timer hoặc gọi recovery. Không sửa thuật toán các worker. Các heartbeat trong allocator/exit chỉ xuất hiện trong nghiệp vụ được gọi; API gate chặn các route đó khi nghiệm thu.
- Tắt Mongo autoIndex/autoCreate và storage bucket initialization trong nghiệm thu. Bucket creation/policy initialization không chạy khi MinIO offline.
- API gate cho staff GET/HEAD, health và staff login/refresh/logout thật. `read-only` chặn API ghi nghiệp vụ. `test-metadata` chỉ cho Support, Draft Document và Notification acknowledgement; database name bắt buộc `kltn_admin_acceptance_test_*`. Các JWT/Staff/Roles/Permissions guards vẫn hoạt động.
- Backend nghiệm thu bind `127.0.0.1`. Response bị chặn vẫn có CORS header để Admin nhận được lỗi. Endpoint workspace acceptance và Jobs API cung cấp trạng thái startup workers.
- UI Support/Draft/Mark Read chặn ghi khi read-only hoặc chưa xác minh chế độ; có loading khi mở ticket, không giữ ticket cũ sau lỗi tải; xác nhận khi chuyển trạng thái kết thúc ticket.
- Notification filter dùng lựa chọn Tất cả/Đã đọc/Chưa đọc; nhãn Support và Monitoring được Việt hóa. Bảng workspace dùng ngày theo múi giờ Việt Nam; tiền có currency VND dùng formatter chính xác, không ép Decimal sang Number.
- Sửa lỗi formatter đã tái hiện: `-0.25` trước đây mất dấu âm vì `BigInt('-0')`; hiện hiển thị `-0,25 ₫`. Test bao phủ số âm nhỏ, âm vượt safe integer và zero thực.
- Sửa mô tả Blockchain: gateway hiện có GET bằng chứng nộp hồ sơ khoản vay, nhưng chưa có nguồn đang hoạt động xác minh tổng quát contract transaction cho Explorer. Không gọi các hàm record/submit để kiểm tra.

## 3. Features còn PARTIAL/UNAVAILABLE

| Chức năng | Phạm vi thực tế / giới hạn |
|---|---|
| Customer 360 | Liên kết và lịch sử local; capacity/core balances không giả lập khi thiếu snapshot |
| Advanced Loan Detail | Evidence tabs/lịch trả nợ từ backend; opening principal theo kỳ UNAVAILABLE khi thiếu nguồn rõ nghĩa |
| Support | Metadata/version/assignee/history được kiểm thử trên Mongo test; browser real staff còn BLOCKED |
| Products | Catalog/detail read-only; LIVE provider đang offline |
| Documents | Draft/version/history có; publish/disable chưa có consumer và immutable policy/application snapshot đã phê duyệt. Không có nút Publish hoạt động giả |
| Sync Drift | GET có giới hạn/timeout và phân biệt unavailable/unverified; chưa có nguồn timestamp/snapshot đủ để gán STALE hoặc reconciliation tiền đầy đủ |
| Permissions | Catalog/matrix tĩnh và permission-aware navigation; chưa có real EMPLOYEE session (database hiện không có EMPLOYEE active) |
| Notifications | Queue/support issues và per-staff acknowledgement giới hạn; không phải lịch sử mọi sự kiện hệ thống |
| Blockchain | References local UNVERIFIED; limited application-evidence GET tồn tại, gateway chưa bật; Explorer LIVE UNAVAILABLE |
| Dashboard/Reports | Aggregate local và source warnings; gross disbursement UNAVAILABLE, không dùng fee ledger làm authoritative gross |
| Jobs | Lịch sử đã quan sát; mode hiển thị startup disabled, không suy luận workers idle từ lịch sử rỗng |
| Policy History | Chỉ versions/snapshots thực đã lưu; không dựng lịch sử effective date |

Nguồn Fineract Java có `principalLoanBalanceOutstanding` trên schedule period; chưa có bằng chứng đây là **opening** principal theo semantics cần hiển thị và payload LIVE hiện hữu. Không đổi nhãn field đó thành opening principal hoặc tính lại lịch trên frontend.

Read model cần bổ sung khi có nguồn được xác minh: provider/tenant/loan ID, transaction ID/type/status, amounts/components/currency, reversal link, immutable effective snapshot, provider observedAt/lastSyncedAt và reconciliation evidence. Không backfill zero, không tạo lịch sử tài chính giả.

## 4. Environment readiness / Docker

| Thành phần | Kết quả |
|---|---|
| MongoDB `p2p_lending` | PASS kết nối; 46 collections |
| Backend read-only bootstrap | PASS trên API thật; health 200; anonymous Analytics 401; Support/approve POST 403 |
| Admin | PASS build/start và trang login; Dashboard anonymous chuyển về login |
| Fineract | FAIL — endpoint `http://127.0.0.1:8082/fineract-provider/api/v1`, ECONNREFUSED |
| MariaDB | Stopped/Exited255; volume hiện hữu 331,9 MB; chưa kiểm tra logical DB integrity khi stopped |
| MinIO | Stopped/Exited0; volume hiện hữu 41,84 MB |
| Blockchain | Chưa bật cấu hình gateway; LIVE UNAVAILABLE |

Docker Desktop host log ghi `dockerAPI: stopping (closing API proxies)` lúc **07/10/2026 08:56:39 UTC+7**, trước khi Fineract/MariaDB cùng dừng lúc 08:56:50. Dấu hiệu xác nhận runtime Docker bị dừng; chưa xác định thao tác/nguyên nhân khởi phát shutdown. Inspect không ghi OOM hoặc runtime Error; tail 300 dòng không phát hiện corruption/migration failure. Kết quả này không chứng minh MariaDB dữ liệu logic nguyên vẹn.

Fineract/MariaDB thuộc network `fineract-dev_default`; MinIO thuộc `p2p-backend_default`. Port 8082 khớp mapping của container. Service chưa trả HTTP nên path/auth/tenant không được đánh dấu PASS. Environment names và presence được audit, không ghi credential values.

JDBC tenant registry trỏ `db:3306/fineract_tenants`; tenant DB hostname cũng `db:3306`. Container dùng SSL=false và Basic authentication=true; các biến credentials cần thiết có giá trị. MariaDB publish 3306; MinIO publish API 9005 và console 9001. `docker-configuration.json` ghi mappings và credential-presence booleans, không lưu secret values.

MariaDB `/var/lib/mysql` dùng anonymous volume **`cae6790997fda1f964c2e3d3cbb6142b70433ee359d6c4cb387005b7d7063db2`**. MinIO `/data` dùng **`p2p-backend_backend_minio_data`**. MariaDB còn bind config và init SQL hiện hữu; Fineract không lưu DB trong filesystem container. Không recreate container hoặc thay volume trong lượt này.

### Lệnh Docker do người dùng thực hiện sau khi phê duyệt

Trước khi start, xác nhận backup/snapshot hiện hữu, container/image/volume đúng, và khả năng startup recovery/migration trên dữ liệu hiện hữu. Các lệnh dưới đây **chưa được thực thi**:

```powershell
docker start mariadb
docker inspect --format '{{.State.Health.Status}}' mariadb
docker start p2p-backend-minio
```

Fineract có scheduler/COB nội bộ và khả năng startup schema migration. `ADMIN_ACCEPTANCE_MODE` chỉ kiểm soát NestJS, **không kiểm soát Fineract**. Chưa xác minh an toàn các cơ chế này nên không đề nghị chạy Fineract ngay. Sau khi người vận hành phê duyệt backup, schema compatibility và trạng thái scheduler cho dữ liệu đó, lệnh khởi động container hiện hữu là:

```powershell
docker start fineract-dev-fineract-1
```

Không chạy compose recreate/up, database init/reset hoặc migration để thay thế dữ liệu hiện hữu. Volume sizes chỉ chứng minh còn dữ liệu vật lý.

## 5. Safe backend và Admin startup

Terminal PowerShell thứ nhất, dùng đúng thư mục để `.env` backend được đọc:

```powershell
Set-Location 'G:\Workspace\Study\HK1_2026_2027\KLTN\backend'
$env:NODE_ENV = 'development'
$env:ADMIN_ACCEPTANCE_MODE = 'read-only'
$env:PORT = '3000'
$env:CORS_ORIGIN = 'http://localhost:3001,http://127.0.0.1:3001'
npm run build
node dist/src/main.js
```

Đợi MongoDB connected và **đủ bốn dòng startup disabled**. Nếu thiếu, dừng phiên nghiệm thu. Không chạy `npm run start:dev` trong terminal khác thiếu flag. Shell overrides được ưu tiên; không sửa `.env` thực.

Terminal thứ hai:

```powershell
Set-Location 'G:\Workspace\Study\HK1_2026_2027\KLTN\admin-portal'
$env:NEXT_PUBLIC_API_BASE_URL = 'http://localhost:3000'
npm run build
npx next start -H 127.0.0.1 -p 3001
```

Mở `http://localhost:3001/auth/login`. NEXT_PUBLIC config được nhúng lúc build; thay URL cần build lại. Backend bootstrap đọc `.env` đầu tiên tìm được ở cwd, rồi các vị trí tương ứng source/dist; ConfigModule đọc backend `.env`. Các lệnh trên giữ cwd rõ ràng.

**Chỉ đọc nghiệp vụ không có nghĩa không có mọi loại DB write:** staff login/refresh/logout có thể lưu session/audit/lastLogin, rate limiter vẫn ghi bộ đếm bảo vệ. Không tắt các cơ chế xác thực/bảo vệ này. Các API nghiệp vụ tài chính và metadata dev bị gate chặn.

Để thử metadata, người dùng phải chuẩn bị database test được phê duyệt, có staff đăng nhập hợp lệ và records test phù hợp. Chạy backend trong terminal riêng với `ADMIN_ACCEPTANCE_MODE=test-metadata` và `MONGODB_DB_NAME=kltn_admin_acceptance_test_<tên_đã_chuẩn_bị>`, cùng Mongo URI của môi trường test đó; tiếp tục giữ các biến còn lại như trên. Không dùng tên dev, không dùng phiên fixture và không tự copy/reset passwordHash. Không chạy đồng thời hai backend trên port 3000.

## 6. Staff authentication và browser

**Real staff login: BLOCKED.** Mongo có 1 ADMIN active và 0 EMPLOYEE active. Không có cặp credentials staff local được cấu hình hoặc phiên staff browser hợp lệ. Hash trong database không phải mật khẩu để đăng nhập. Người dùng tự nhập credentials hiện có trên form; không gửi mật khẩu/token vào chat hoặc báo cáo.

Browser thật đã kiểm tra anonymous Dashboard → login, login desktop và tablet 768×1024. Tablet scrollWidth = viewportWidth = 768; không thấy horizontal overflow. Console warn/error ghi nhận 0 ở phạm vi trang login đã kiểm tra. Không submit credentials giả. Tất cả protected screens, exports, confirmations và RBAC với real staff vẫn **BLOCKED**, không suy rộng từ login smoke hoặc fixture HTTP tests.

## 7. Automated verification

| Check | Kết quả thực tế |
|---|---|
| Backend TypeScript / Nest build | PASS |
| Admin TypeScript / Next build | PASS |
| Backend Jest | **875 PASS, 59 SKIP**, 94 suites PASS / 2 opt-in suites SKIP |
| Acceptance configuration/lifecycle safety | **16 PASS** nằm trong Backend Jest; cả off/read-only/test-metadata; Mongo DDL, storage init, default workers và route policy |
| Opt-in Analytics + Workspace Mongo | **97 PASS**, 5 suites: **59 tests dùng Mongo test thật**, 38 unit/read-boundary tests |
| Analytics Mongo subset | 32 PASS với real isolated Mongo |
| Workspace Mongo subset | 27 PASS với real isolated Mongo |
| Admin unit / workspace / permissions / remediation | **28 PASS**; formatter âm/precision được bổ sung assertion |
| Architecture boundary | PASS |
| New acceptance code + affected Admin lint | 0 errors / 0 warnings |
| Existing affected backend lint | Chưa sạch: env.validation 29 errors, storage 6 errors bằng HEAD; funding 306 errors/4 warnings (HEAD 307/4). Không sửa hàng loạt business code |
| Git diff check | PASS; có cảnh báo line ending của các files hiện hữu |
| Real API gate | PASS 401/403 đúng scope; CORS trả origin hợp lệ; không phải real staff login PASS |
| Real Fineract connectivity | FAIL — ECONNREFUSED |

Mongo integration dùng database test mới tên riêng, được giữ nguyên sau chạy; không drop/reset/delete. HTTP test principals/provider stubs chỉ là bằng chứng tự động cho boundary/persistence/permissions, không phải REAL E2E authentication hoặc LIVE financial reconciliation.

Evidence: số liệu Jest, safety và lint được tóm tắt trong bảng trên; các JSON log đầy đủ đã được loại khỏi repository. `mongo-integration.json`, `real-api-gate-final.json` và `existing-lint-comparison.json` vẫn được giữ lại.

## 8. One-shot manual acceptance

Dùng duy nhất [manual-checklist.md](manual-checklist.md). Bao phủ tất cả màn hình, desktop/tablet, date filters, exports, error/empty/unavailable, permission checks và metadata riêng trên test DB. Hiện các bước protected được đánh dấu BLOCKED; người dùng ghi actual result sau đăng nhập.

Financial reconciliation hiện **LOCAL/UNAVAILABLE**, chưa LIVE. Không dùng fee ledger làm authoritative gross disbursement hoặc suy phần thiếu thành lãi/revenue. Những khoản số liệu local trong báo cáo tài chính trước không được nâng trạng thái LIVE bằng lượt kiểm tra này.

## 9. Remaining blockers

1. Real ADMIN login và một real EMPLOYEE account/session được người dùng cấp đúng quyền; không tự tạo/reset.
2. Phê duyệt và kiểm chứng an toàn recovery/migrations/scheduler trước khi start Fineract/MariaDB trên volume hiện hữu; sau đó mới verify HTTP auth/tenant và authoritative payload.
3. MinIO stopped; storage/document evidence cần service thật cùng quyền hợp lệ.
4. Database test được chuẩn bị cho manual metadata writes có real staff login; test fixture principals không đáp ứng prerequisite này.
5. Authoritative disbursement/reversal/sync snapshots, opening principal evidence, document consumer/version policy và trusted contract blockchain verification.
6. Component/protected browser E2E chưa có bằng chứng thật; broad backend lint debt còn tồn tại.

## 10. Git / database safety và changed files

Branch giữ `dev`; không commit/push/reset/revert/stash, không xóa file/data, không seed/migrate/index dev. Không sửa SmartCA/Smart OTP/allocator/money flow hoặc project P2P tham chiếu. Baseline modified/untracked được bảo vệ; file list/hashes cuối nằm trong `git-safety.json` và `changed-files.json`.

Hash nội dung trước/sau: **45/46 collections dev giữ nguyên**, gồm toàn bộ dữ liệu tài chính và metadata workspace. `security_rate_limits` tăng 54→55 documents do request kiểm tra thật đi qua bộ đếm bảo vệ; được giữ nguyên, không reset/xóa để làm đẹp báo cáo. Vì vậy không tuyên bố toàn database hoàn toàn không có write. `database-safety.json` ghi rõ ngoại lệ này.

Changed source chính: acceptance config/tests, bootstrap/Mongo config, bốn lifecycle hooks, storage init hook, workspace/Jobs metadata, UI metadata write gating/loading/filter/format/confirmation, formatter âm và test, VI/EN catalogs, `.env.example`, read-only diagnostic script. Không chỉnh `.env` thực hay credentials. Server và browser kiểm tra tạm đã được dọn; Docker vẫn stopped như trước.
