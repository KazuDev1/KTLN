## Tài liệu tích hợp các script PowerShell (pwsh)

Mục tiêu: cung cấp một tài liệu duy nhất mô tả công dụng, tham số, endpoint và cách chạy của các script trong thư mục gốc để tích hợp với app (React Native/web, v.v.).

### Tiền đề chung
- Hệ thống chạy bằng Docker Compose: Keycloak (9000), Fineract (8080), MariaDB.
- Biến môi trường Fineract đã trỏ đúng Keycloak (issuer, jwks) và audience khớp `community-app`.
- Mọi API gọi tới Fineract đều cần headers:
  - `Authorization: Bearer <JWT>`
  - `Fineract-Platform-TenantId: default`
  - `Accept: application/json`

> Phân biệt quan trọng
- Token admin (Keycloak user: `mifos` hoặc user quản trị) dùng cho ADMIN API: `/api/v1/...` (offices, clients, savingsaccounts, ...)
- Token self-service (Keycloak user: khách hàng) dùng cho SELF API: `/api/v1/self/...` (self/clients, self/savingsaccounts, ...)
  - AppUser trong Fineract phải `isSelfServiceUser = true`, có role `Self Service User`, map tới `client` tương ứng.

---

### 01-setup-docker.ps1
- Chức năng: chuẩn bị network/volumes/images, khởi động các container cần thiết.
- Đầu vào: không.
- Kết quả: các container sẵn sàng (db, keycloak, fineract, web nếu có).

Cách chạy:
```powershell
pwsh ./01-setup-docker.ps1
```

---

### 02-setup-keycloak.ps1
- Chức năng: cấu hình Keycloak cho realm `fineract`, tạo user mặc định, client `community-app`, thêm mapper `tenant` nếu cần.
- Mặc định:
  - Keycloak URL: `http://118.69.41.95:9000`
  - Realm: `fineract`
  - User: `user1/ClientTest123@`
  - Client: `community-app` (Public) + bật `Direct Access Grants`

Cách chạy:
```powershell
pwsh ./02-setup-keycloak.ps1
```

Ghi chú:
- 409 Conflict ở bước tạo realm/user/client là bình thường nếu đã tồn tại (idempotent). Script sẽ tiếp tục.
- Nếu lấy token password grant bị `invalid_grant`, hãy đảm bảo user không còn `Required Actions` và mật khẩu không `Temporary`.

---

### 02a-create-user-mifos.ps1
- Chức năng: tạo user (ví dụ `mifos/password` hoặc `user1/ClientTest123@`) trên Keycloak qua REST, idempotent.

Chạy:
```powershell
pwsh ./02a-create-user-mifos.ps1
```

---

### 03-test-oauth.ps1
- Chức năng: kiểm tra chuỗi OAuth2 và một số API cơ bản.
- Biến cấu hình đầu file:
  - `$keycloakUrl`, `$fineractBaseUrl`, `$username`, `$password`, `$clientId`, `$clientSecret`.
- Luồng:
  1) Lấy token bằng password grant. Script tự thử theo thứ tự: Public (không secret) → Confidential (có secret) nếu thất bại.
  2) Gọi thử ADMIN API: `/api/v1/offices`, `/api/v1/clients`, `/api/v1/savingsaccounts` (chỉ thành công với token admin).
  3) Gọi SELF API: `/api/v1/self/userdetails` (chỉ thành công với token self-service hợp lệ).

Chạy:
```powershell
pwsh ./03-test-oauth.ps1
```

Lưu ý:
- Nếu bạn dùng token self-service (user1) để gọi ADMIN API sẽ ra 401/403. Hãy dùng token admin cho ADMIN API, và token self cho SELF API.

---

### 04-test-react-native.ps1
- Chức năng: mẫu gọi API theo chuẩn app RN (timeout, headers chuẩn, token lấy từ SecureStore/Keychain, ...).
- Sử dụng làm tham chiếu để tích hợp trong app.

---

### 05-create-savings-product.ps1
- Chức năng: tạo Savings Product dùng để test các tài khoản tiết kiệm.
- Endpoint: `POST /api/v1/savingsproducts`
- Tham số thường gặp: interest rate, minBalance, withdrawalFee, ...
- Lỗi 400: do thiếu fields bắt buộc hoặc định dạng ngày/locale. Xem `developerMessage` trong response.

Chạy:
```powershell
pwsh ./05-create-savings-product.ps1
```

---

### 06-create-client.ps1
- Chức năng: tạo Client (mặc định chưa Active) qua ADMIN API.
- Endpoint: `POST /api/v1/clients`
- Body mẫu:
```json
{
  "officeId": 1,
  "legalFormId": 1,
  "firstname": "Test",
  "lastname": "Client",
  "active": false,
  "dateFormat": "dd MMMM yyyy",
  "locale": "en"
}
```

Chạy:
```powershell
pwsh ./06-create-client.ps1
```

---

### 07-activate-existing-client.ps1
- Chức năng: activate client đã tạo.
- Endpoint: `POST /api/v1/clients/{clientId}?command=activate`
- Body:
```json
{ "activatedOnDate": "31 October 2025", "dateFormat": "dd MMMM yyyy", "locale": "en" }
```

Chạy:
```powershell
pwsh ./07-activate-existing-client.ps1
```

---

### 07-create-savings-account.ps1
- Chức năng: tạo Savings Account cho client.
- Endpoint: `POST /api/v1/savingsaccounts`
- Kết quả: id tài khoản tiết kiệm (Pending/Submitted/Active tùy flow và product).

Chạy:
```powershell
pwsh ./07-create-savings-account.ps1
```

---

### 08-approve-activate-individual.ps1
- Chức năng: phê duyệt và kích hoạt Savings Account.
- Endpoints:
  - `POST /api/v1/savingsaccounts/{id}?command=approve`
  - `POST /api/v1/savingsaccounts/{id}?command=activate`
- Body mẫu (approve/activate):
```json
{ "approvedOnDate"|"activatedOnDate": "31 October 2025", "dateFormat": "dd MMMM yyyy", "locale": "en" }
```

Chạy:
```powershell
pwsh ./08-approve-activate-individual.ps1
```

---

### 09-fund-accounts.ps1
- Chức năng: nạp tiền vào Savings Account, in số dư và lịch sử giao dịch.
- Luồng chính:
  1) `GET /api/v1/savingsaccounts` → đọc `pageItems` → chọn account mục tiêu (ưu tiên `Active`).
  2) Nếu chưa Active: tự động `approve` + `activate` (ngày theo định dạng `dd MMMM yyyy`).
  3) `POST /api/v1/savingsaccounts/{id}/transactions?command=deposit`
     - Body:
     ```json
     { "transactionDate": "31 October 2025", "transactionAmount": 1000.00, "dateFormat": "dd MMMM yyyy", "locale": "en", "paymentTypeId": 1 }
     ```
  4) Kiểm tra số dư:
     - `GET /api/v1/savingsaccounts` hoặc `GET /api/v1/savingsaccounts/{id}`
     - Đọc từ `summary.accountBalance` và `summary.availableBalance`.
  5) Lịch sử giao dịch:
     - `GET /api/v1/savingsaccounts/{id}/transactions/search?limit=50&orderBy=transactionDate&sortOrder=DESC`
     - Nếu rỗng, thêm filter ngày: `fromSubmittedDate`/`toSubmittedDate` (`yyyy-MM-dd`) hoặc `types=20` (deposit, tùy cấu hình).

Chạy:
```powershell
pwsh ./09-fund-accounts.ps1
```

Ghi chú quan trọng:
- Phản hồi deposit thường có `resourceId` (thường là savingsId) và `subResourceId` (transactionId). Không thay `accountId` theo `resourceId` nếu bạn đã biết id chuẩn.
- Nếu search trả 0 nhưng balance tăng, hãy mở rộng khoảng ngày hoặc kiểm tra field trả về (`pageItems` vs `content`).

---

### SELF API cho app (tham khảo nhanh)
- `GET /api/v1/self/clients`
- `GET /api/v1/self/clients/{clientId}/accounts`
- `GET /api/v1/self/savingsaccounts`
- `GET /api/v1/self/savingsaccounts/{id}`
- `GET /api/v1/self/savingsaccounts/{id}/transactions`

Lưu ý: SELF API yêu cầu token của người dùng self-service, không phải token admin.

---

### Chẩn đoán nhanh lỗi thường gặp
- 401 khi gọi ADMIN API bằng token self → dùng token admin.
- 401 tất cả endpoint dù token OK → kiểm tra issuer/jwks/audience trong env Fineract khớp Keycloak 9000; đảm bảo không có biến `SPRING_*` ghi đè sai.
- 400 invalid_grant khi lấy token → sai user/pass hoặc user còn Required Actions/Temporary password; bật Direct Access Grants cho client.
- 404 ở self endpoints → thiếu `/api` trong path hoặc module self-service bị tắt.
- 405 ở transactions → gọi nhầm `GET .../transactions` thay vì `/transactions/search`.





