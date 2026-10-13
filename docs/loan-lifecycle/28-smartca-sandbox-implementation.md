# VNPT SmartCA Sandbox — 2026-10-11

Cập nhật kiểm chứng kết nối và MongoDB: [real Sandbox verification](29-smartca-real-sandbox-verification.md). Các kết quả database bị chặn bên dưới là lịch sử của lượt triển khai ban đầu.

Đã triển khai client Web API và kiểm tra chứng thư trên module hợp đồng hiện hữu. **Chưa hoàn tất ký PDF thật; không có giao dịch VNPT thật nào được đánh dấu SIGNED.**

## Audit

- Backend NestJS/Mongoose có `modules/contract`, `integrations`, `modules/loan`, `modules/investment`, `modules/auth`, `modules/ekyc`. Không tạo hệ thống hợp đồng song song.
- ContractService tạo PDF bằng `loan-application-contract-pdf.ts`, băm SHA-256, lưu private MinIO qua ObjectStorageService, cấp URL đọc có thời hạn. Contract APPLICATION kiểm tra ID/version/hash, PENDING -> ACTIVE sau ký.
- Borrower ký đề nghị vay một lần. Hợp đồng FUNDED tự tạo từ đề nghị đã ký và investor acceptances; đối soát số tiền/hash/version. Source dùng **FUNDED**, không có trạng thái tên FULLY_FUNDED trong flow này.
- LoanService.orchestrateFundedLoan chỉ đánh giá giải ngân khi loan FUNDED và hợp đồng cuối ACTIVE. Không đổi funding/payout/Fineract/transfer.
- InvestmentController kiểm tra eKYC APPROVED, transaction PIN và Smart OTP trước đầu tư; không thay bằng SmartCA.
- JwtAuthGuard và RolesGuard toàn cục. Endpoint mới yêu cầu BORROWER, lọc loan theo borrowerId, kiểm tra eKYC APPROVED.
- EkycProfile chỉ có citizenIdMasked/citizenIdHash. CCCD nhập lại được so SHA-256 theo quy tắc EkycService; không dùng user ID nội bộ làm user_id VNPT, không lưu/log CCCD nhập lại.
- Mobile Expo 57 có modal ký tại loan-application-review; ContractScreen cuối chỉ đọc. Đã đọc docs Expo 57; không thêm native SDK/dependency. Admin có oversight/contracts hiển thị signatureMethod; không sửa admin.
- Provider VNPT cũ là skeleton. Mock cũ vẫn chỉ là simulator development, không tạo chữ ký VNPT; UI bổ sung nhãn môi trường mô phỏng.

## Tài liệu và API

Đã đọc hai trang VNPT được yêu cầu, hai PDF liên kết và các bộ Postman trong api_smartCA:

- https://doitac-smartca.vnpt.vn/help/docs/tich-hop-ky-so-webapi/
- https://doitac-smartca.vnpt.vn/help/docs/tai-lieu-tich-hop-ky-so/
- https://doitac-smartca.vnpt.vn/help/document/Tai_lieu_tich_hop_smartca_v4.1.pdf
- https://doitac-smartca.vnpt.vn/help/document/TichHopKySoSmartCA.pdf

Chọn profile sp769 v4.1 khớp Postman; không trộn với profile OAuth theo người dùng và /csc của tài liệu còn lại. grant_type=client_credentials và scope=sign dựa trên GET_ACCESS_TOKEN Postman.

| API | Đã triển khai | Kiểm chứng |
|---|---|---|
| POST https://rmgateway-mobile.vnptit.vn/auth/token | Client, cache expiry, gộp requests token đồng thời | Mock PASS; chưa gọi thật |
| POST https://rmgateway.vnptit.vn/sca/sp769/v1/credentials/get_certificate | Client + borrower endpoint + Mobile preflight | Mock PASS; chưa gọi thật |
| POST /v1/signatures/sign | Client cấp thấp ký hash | Mock timeout PASS; **chưa nối khởi tạo giao dịch hợp đồng thật** |
| POST /v1/signatures/sign/{transaction_id}/status | Client cấp thấp | Mock PASS; **chưa đồng bộ giao dịch VNPT vào DB** |

Không dùng credentials mẫu Postman để gọi thật. Các API chưa đủ đặc tả:

- Webhook: BLOCKED_BY_DOCUMENTATION, có payload nhưng chưa có cơ chế xác thực/replay; không mở callback public.
- PDF ký: BLOCKED_BY_DOCUMENTATION, cần xác nhận encoding/algorithm/signing profile của signature_value và triển khai assembly/verification. API trả chữ ký hash, không phải PDF hoàn chỉnh.
- Mã trạng thái từ chối/hết hạn/pending của profile này chưa đầy đủ; không suy diễn SIGNED từ HTTP 200 hay signature_value.
- Deep link SmartCA Demo cho flow sp769 chưa có contract cụ thể; không bịa scheme hay URL.

## Cấu hình và UI

Giữ tên SMART_CA_* hiện hữu. Không sửa .env chứa secret hoặc cấu hình production. Để dùng sandbox:

```dotenv
SMART_CA_ENABLED=true
SMART_CA_PROVIDER=vnpt
SMART_CA_ENVIRONMENT=development
SMART_CA_CLIENT_ID=<local credential>
SMART_CA_CLIENT_SECRET=<local credential>
SMART_CA_BASE_URL=https://rmgateway.vnptit.vn/sca/sp769
SMART_CA_TOKEN_URL=https://rmgateway-mobile.vnptit.vn/auth/token
```

Networking mặc định tắt. Enabled ở production bị từ chối. Validate credentials và exact URL lúc khởi tạo; chặn redirect để không chuyển secret sang host khác. Callback URL chưa hoạt động; profile này không dùng redirect OAuth.

Endpoint JWT borrower mới:

```text
POST /api/v1/borrower/loans/:loanId/application-contract/smart-ca/certificate
Body: { "citizenId": "<CCCD trùng eKYC>" }
```

Trả available, serial/validity metadata và readiness/blocker; không trả CCCD/token/cert_data. Có chứng thư không đồng nghĩa hợp đồng đã ký.

Mobile bổ sung nhập CCCD, kiểm tra chứng thư và hướng dẫn kích hoạt. Với provider thật, nút xác nhận đọc trạng thái thay vì gọi confirm simulator, chỉ tiếp tục nếu SIGNED. Chưa có polling tự động, mở Demo, đầy đủ terminal states VNPT hay tải PDF ký thật. UI xem PDF gốc vẫn giữ nguyên.

## Bảo mật và lưu trữ

- Request timeout 10 giây; lỗi đã lọc, không log token/secret/raw response.
- Read API retry một lần trên 401/502/503/504; sign không retry kết quả mơ hồ.
- Provider nghiệp vụ kiểm tra connectivity rồi trả SMART_CA_BLOCKED_BY_DOCUMENTATION trước yêu cầu ký remote. **Chưa lưu provider transaction ID, signed PDF hoặc lịch sử ký thật.** Reservation/concurrency và recovery giao dịch thật còn phải triển khai khi signing profile được xác nhận.
- Không có public callback, nên callback giả/replay không thể hoàn tất hợp đồng qua adapter này. Chưa có test callback trùng thật do chưa có authentication contract.
- Gỡ TTL expiresAt khỏi schema để bảo toàn lịch sử. Index TTL đang tồn tại trong DB vẫn cần migration. Script chỉ drop đúng TTL index, không xóa hợp đồng/tài liệu. **Chưa áp dụng migration vì MongoDB local chưa kết nối được.**

## Kiểm thử

Chạy trong backend:

```powershell
npx tsc --noEmit
npx jest --runInBand env.validation.spec.ts smart-ca-web-api.client.spec.ts contract.service.spec.ts mock-smart-ca-signing.provider.spec.ts loan-application-contract-pdf.spec.ts investment.controller.spec.ts smart-otp.service.spec.ts
npx ts-node -r tsconfig-paths/register scripts/check-smart-ca-sandbox.ts
npx ts-node -r tsconfig-paths/register scripts/test-smart-ca-database.ts
npx ts-node -r tsconfig-paths/register scripts/migrate-smart-ca-retention.ts
```

- **56/56 PASS, 7 suites**: VNPT responses mock, timeout/refusal/malformed response/token expiry/retry, fail-closed completion, Nest ContractService với model mocks, authorization/eKYC, PDF và Smart OTP regression. Không phải E2E ký thật.
- TypeScript backend/mobile: PASS.
- Lint client/provider/DTO mới: PASS. Các file backend hiện hữu được sửa còn FAIL (formatting/unsafe-any); không báo toàn project lint PASS. Mobile các file sửa: 0 errors, 13 warnings.
- Sandbox connectivity: **BLOCKED_BY_LOCAL_CREDENTIALS**, backend/.env không có biến SmartCA; chưa gửi request thật.
- DB thật: **BLOCKED_BY_DATABASE**, MongooseServerSelectionError kể cả directConnection. Script dùng collection UUID riêng, kiểm tra roundtrip, unique provider ID, conditional update và không TTL; chưa tới các assertions khi DB chưa sẵn sàng.
- Retention dry-run không thành công vì DB chưa sẵn sàng. Không reset DB hoặc xóa hợp đồng.
- E2E: **BLOCKED_BY_TEST_CERTIFICATE** cùng blocker signing profile/PDF verification.
- Chưa build Android hoặc kiểm tra UI trên thiết bị thật.

## File sửa/tạo

- Backend: .env.example; src/config/{app.config.ts,env.validation.ts,env.validation.spec.ts}; src/common/constants/error-code.constant.ts.
- Integrations: integration.types.ts, integrations.module.ts, smart-ca-signing.provider.ts, mock-smart-ca-signing.provider.spec.ts; mới smart-ca-web-api.client.ts và smart-ca-web-api.client.spec.ts.
- Contract: contract.controller.ts, contract.service.ts, contract.service.spec.ts, schemas/smart-ca-signing-transaction.schema.ts; mới dto/check-smart-ca-certificate.dto.ts.
- Scripts mới: check-smart-ca-sandbox.ts, test-smart-ca-database.ts, migrate-smart-ca-retention.ts.
- Mobile: src/features/finance/api/finance.api.ts và components/loan-application-review-screen.tsx.
- Docs: báo cáo này và 20-smartca-signature.md.

Không đổi branch, commit/push, reset/revert, hoặc xóa hợp đồng. Giữ nguyên file untracked có sẵn của người dùng.

## Sau khi có Demo

1. Cấu hình credentials local, chạy connectivity script; không gửi secret qua chat.
2. Bật MongoDB, chạy test riêng; dry-run retention migration rồi chạy thêm --apply để chỉ gỡ TTL.
3. Kích hoạt chứng thư Demo và kiểm tra từ Mobile với CCCD trùng eKYC.
4. Xin VNPT xác nhận raw RSA/ECDSA hay CMS, thuật toán/hash/signing input PDF, mã pending/rejected/expired và webhook authentication. Postman không có responses cho các trường hợp này.
5. Triển khai ByteRange/CMS assembly, trust-chain/revocation/timestamp verification; lưu PDF và bằng chứng bất biến. Thêm reservation DB/idempotency/polling/recovery rồi mới mở nghiệp vụ ký thật.
6. Chạy E2E Demo và kiểm chứng PDF độc lập trước cho phép ACTIVE; giữ borrower ký một lần và investor Smart OTP.
