# SmartCA — xác minh Sandbox và MongoDB, 2026-10-11

Tiếp tục implementation hiện hữu; không gửi request ký số, không commit/push/đổi branch/reset database. **HTTPS Sandbox và MongoDB thật đã kiểm tra thành công. Token và chứng thư thật vẫn chưa kiểm tra được vì credentials chưa có trong cấu hình local.**

## Kết quả theo từng mục

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| HTTPS token endpoint | REAL_SANDBOX_PASS — HTTPS_ONLY | GET https://rmgateway-mobile.vnptit.vn/auth/token trả HTTP 400, TLS bình thường |
| HTTPS certificate endpoint | REAL_SANDBOX_PASS — HTTPS_ONLY | GET https://rmgateway.vnptit.vn/sca/sp769/v1/credentials/get_certificate trả HTTP 405 |
| POST lấy token bằng credentials được cấp | BLOCKED_BY_CREDENTIALS | Thiếu SMART_CA_CLIENT_ID và SMART_CA_CLIENT_SECRET |
| Token expiration/cache/renewal thật | BLOCKED_BY_CREDENTIALS | Chưa có token thật; bộ test mock kiểm tra riêng |
| Tra chứng thư thật | BLOCKED_BY_CREDENTIALS; chưa có cấu hình Test account | Chưa gửi POST; cần SMART_CA_TEST_USER_ID là identity Sandbox VNPT cấp |
| NestJS + MongoDB persistence | PASS — DATABASE_REAL | Schema thực tế, create/read, unique providerTransactionId, conditional update và không TTL |
| Migration retention | PASS — không cần đổi index | Dry-run và --apply: ttlIndexesFound=0; historyUnchanged=true |
| Unit/Nest regression | MOCK_TEST_PASS | 68/68 tests, 9 suites |

HTTP 400/405 của request GET không có xác thực chỉ chứng minh khả năng kết nối HTTPS; **không chứng minh xác thực thành công hoặc chứng thư hợp lệ**.

## Credentials và cách backend nạp cấu hình

Đã kiểm tra process environment, Windows User/Machine environment và các file .env trong backend, mobile, admin-portal; không tìm thấy biến SmartCA/VNPT. Không lấy credentials mẫu từ Postman làm credentials cá nhân VNPT đã cấp. Không đọc/in giá trị secret để báo cáo.

File local cần bổ sung:

`G:\Workspace\Study\HK1_2026_2027\KLTN\backend\.env`

Tên biến chính xác và mapping:

| Env | ConfigService |
|---|---|
| SMART_CA_ENABLED | integrations.smartCaEnabled — boolean |
| SMART_CA_PROVIDER | integrations.smartCaProvider — mock/vnpt |
| SMART_CA_ENVIRONMENT | integrations.smartCaEnvironment — development/production |
| SMART_CA_CLIENT_ID | integrations.smartCaClientId |
| SMART_CA_CLIENT_SECRET | integrations.smartCaClientSecret |
| SMART_CA_BASE_URL | integrations.smartCaBaseUrl |
| SMART_CA_TOKEN_URL | integrations.smartCaTokenUrl |
| SMART_CA_CALLBACK_URL | integrations.smartCaCallbackUrl — chưa mở webhook |
| SMART_CA_TEST_USER_ID | Chỉ script diagnostic; identity Test, không dùng làm ID nội bộ KLTN |

Code không sử dụng SMARTCA_CLIENT_ID, SMARTCA_ENV hay giá trị environment=sandbox. Sandbox hiện được biểu diễn bằng SMART_CA_ENVIRONMENT=development và allowlist URL UAT.

- main.ts tìm .env từ process.cwd(), rồi vị trí tương đối với entrypoint source/dist; dotenv không ghi đè process environment.
- AppModule dùng ConfigModule.forRoot(envFilePath=process.cwd()/.env), validateEnv và các factory appConfig/integrationsConfig. Khi chạy npm trong backend, file là backend/.env. Bootstrap cũng có fallback khi cwd khác.
- Script cũ dùng dotenv/config, phụ thuộc cwd và tự dựng ConfigService. Đã thay bằng loader tuyệt đối backend/.env, giữ process env ưu tiên, và diagnostic module NestJS dùng chính các factory/validator/provider của dự án.
- Chẩn đoán Nest thật ghi nhận: enabled=false, provider=mock, clientIdPresent=false, clientSecretPresent=false. Injection hoạt động; nguồn cấu hình hiện chưa có credentials.
- Test Nest riêng dùng fixtures mock xác nhận mapping đúng vào client; không coi đó là credentials thật.

## Sandbox/Production và xác thực

Đối chiếu lại tài liệu chính thức:

- https://doitac-smartca.vnpt.vn/help/docs/tich-hop/tich-hop-ky-smart-ca/ky-so/webapi/tai-lieu-tich-hop-chi-tiet/
- https://doitac-smartca.vnpt.vn/help/document/Tai_lieu_tich_hop_smartca_v4.1.pdf

Profile ký hiện tại là sp769: UAT https://rmgateway.vnptit.vn/sca/sp769; production https://gwsca.vnpt.vn/sca/sp769. Token endpoint/grant dựa trên GET_ACCESS_TOKEN Postman trong project: POST https://rmgateway-mobile.vnptit.vn/auth/token, form grant_type=client_credentials, scope=sign, client_id/client_secret. Credentials dùng sp_id/sp_password trong certificate/sign request theo profile đó. Không trộn với OAuth theo người dùng của profile /csc. Chưa có credential để xác minh hai gateway này chấp nhận cùng bộ credentials được cấp.

Client hiện chỉ cho exact URL Sandbox, disabled mặc định và từ chối enabled trong production. Chưa kiểm chứng nguồn cấp credentials là Sandbox chỉ bằng sự tồn tại của một giá trị; người dùng phải lấy đúng bộ Test đã được VNPT cấp. Không thử credentials Production trên UAT.

Script đã chuẩn bị các kiểm tra thật khi cấu hình sẵn sàng: lấy token và expiration, gọi lần hai xác nhận không thêm request token, invalidation rồi reacquire xác nhận request token mới, certificate lookup tùy identity Test. Với client_credentials, renewal là lấy token mới; không bịa refresh_token grant. Chỉ xuất status/count/expiry và mã lỗi đã lọc; không xuất token, secret, CCCD hay raw provider response.

Authentication failure, timeout, invalid response, cache/expiry và retry đã kiểm tra bằng mock. Chưa có negative-auth test với credentials cá nhân thật; không suy diễn kết quả từ mock hay dùng credentials mẫu.

## MongoDB — nguyên nhân và khắc phục

- URI hiệu lực trỏ localhost:27017, database p2p_lending, có directConnection. URI không có credentials; không đổi URI hoặc .env.
- Ban đầu Docker daemon chưa chạy, container p2p-backend-mongo đã dừng. Dịch vụ MongoDB Windows cũng dừng; Start-Service bị từ chối quyền. Không sửa dbPath hoặc dùng một database rỗng thay dữ liệu hiện hữu.
- Chạy docker desktop start; sau khi engine sẵn sàng, docker start p2p-backend-mongo để dùng lại đúng container và volume p2p-backend_backend_mongo_data tại /data/db.
- db.hello()/ping: ping=1, isWritablePrimary=true, replica set rs0. Container hiện healthy, port 27017 hoạt động.
- Collection giao dịch thật có unique id và providerTransactionId, indexes borrower/loan/status; expiresAt_1 là index thường, **không có expireAfterSeconds**.
- Test Mongoose đã PASS; sau đó nâng script thành test NestJS/Mongoose với cấu hình database thực tế. Test chỉ ghi vào collection tên UUID riêng rồi dọn collection do test tạo; không ghi/xóa hợp đồng hay giao dịch nghiệp vụ hiện hữu. Duplicate phải có lỗi 11000; không coi mọi lỗi đều là pass.
- Migration chạy dry-run và --apply, không cần drop index nào. Snapshot SHA-256 toàn bộ nội dung ba collection trước/sau bằng nhau; counts contracts=18, loans=10, smart_ca_signing_transactions=0. Không in nội dung tài liệu hoặc identifiers.
- SmartCA collection hiện không có giao dịch nghiệp vụ để kiểm chứng lịch sử cũ; test synthetic chứng minh schema/persistence, không phải một giao dịch VNPT thật.

## Audit đường từ signHash đến PDF hợp lệ

Giữ borrower ký một lần và investor Smart OTP. PDF generation/hash/storage hiện hữu không đổi.

1. ContractService tạo PDF gốc, SHA-256 toàn file, lưu documentHash/documentObjectKey. Hash toàn file dùng binding/integrity; không tự đồng nhất với hash ký PDF ByteRange hoặc CMS signed attributes.
2. signHash là client cấp thấp. VnptSmartCaSigningProvider.createSigningTransaction kiểm tra connectivity rồi fail-closed trước request ký remote. Chưa có giao dịch VNPT thật được lưu.
3. getSmartCaSigningTransaction hiện đọc DB và xử lý hết hạn local; chưa nối raw transactionStatus vào xác minh/chuyển trạng thái giao dịch VNPT. Confirm endpoint thực tế vẫn chỉ dành cho mock development.
4. Schema có contract/user/version/hash/provider ID/certificate metadata/signature reference/status/timestamps; còn thiếu reservation trước remote request, correlation request ID so với provider ID, unique active-sign intent, evidence hash/reference, signed PDF reference/hash, lỗi đã lọc và lịch sử chuyển trạng thái cho flow thật.
5. Chưa có CMS/PAdES assembly, PDF signature field/Contents placeholder/ByteRange, certificate-chain/revocation/timestamp verification hoặc signed-PDF storage/download riêng. Chữ ký trên hash chưa được nhận là PDF hợp lệ.
6. Cần VNPT xác nhận format signature_value (raw hay CMS), thuật toán, hash/signing input chính xác, response/lifecycle pending/rejected/expired và webhook authentication/replay contract. Sau đó chuẩn bị PDF một lần, băm đúng signing input, reserve DB trước request, poll/reconcile, kiểm chứng chữ ký/trust chain, nhúng chữ ký không sửa signed ranges, lưu bất biến, verify độc lập và mới cập nhật ACTIVE.

Các mục trên giữ BLOCKED_BY_DOCUMENTATION cho phần đặc tả VNPT chưa đủ; PDF assembly/verification và persistence orchestration cũng là phần triển khai còn thiếu, không tự cho rằng tất cả đã có code chỉ cần credentials.

Phần phân tích PDF tham chiếu [ETSI EN 319 142-1 V1.2.1, PAdES](https://www.etsi.org/deliver/etsi_en/319100_319199/31914201/01.02.01_60/en_31914201v010201p.pdf): chữ ký CMS được nhúng vào signature dictionary và ByteRange xác định vùng byte được ký. Đây là cơ sở chuẩn PDF để phân tích phần còn thiếu, không phải xác nhận VNPT đang trả CMS/PAdES.

## Verification và file thay đổi lượt này

- Backend/mobile TypeScript: PASS.
- Jest: 68/68 PASS, 9 suites (client/config injection/contract/PDF/mock provider/env/investment/Smart OTP/auth guards).
- NestJS + database thật: PASS.
- Sandbox diagnostic: HTTPS_ONLY PASS; token BLOCKED_BY_CREDENTIALS.
- Lint client và test mới: PASS; không thay thế kết luận lint toàn repository từ báo cáo trước.

Lượt này sửa diagnostic scripts, client token-expiry/invalidation và các test liên quan; thêm scripts/lib/load-backend-env.ts, smart-ca-configuration.spec.ts, optional SMART_CA_TEST_USER_ID trong .env.example và báo cáo này. Không mở rộng mobile/business signing.

## Thao tác người dùng cần làm

1. Bổ sung đúng SMART_CA_CLIENT_ID và SMART_CA_CLIENT_SECRET được cấp cho **Test** trong backend/.env hoặc process environment của backend; không gửi secret trong chat.
2. Đặt SMART_CA_ENABLED=true, SMART_CA_PROVIDER=vnpt, SMART_CA_ENVIRONMENT=development. URL có thể dùng mặc định đã allowlist, hoặc khai báo đúng các URL Sandbox trên. Giữ cấu hình Production tắt.
3. Khi có identity Test hợp lệ, bổ sung SMART_CA_TEST_USER_ID cho diagnostic certificate lookup. Đây phải là tài khoản Test của bạn/VNPT cho phép, không phải mẫu trong Postman.
4. Chạy từ thư mục backend:

```powershell
npx ts-node -r tsconfig-paths/register scripts/check-smart-ca-sandbox.ts
npx ts-node -r tsconfig-paths/register scripts/test-smart-ca-database.ts
npx ts-node -r tsconfig-paths/register scripts/migrate-smart-ca-retention.ts --apply
```

MongoDB không còn blocker. Các blocker còn lại: credentials chưa được cấu hình; account/chứng thư Test; signing profile/lifecycle/webhook đặc tả VNPT; PDF verification và flow ký thật chưa triển khai.
