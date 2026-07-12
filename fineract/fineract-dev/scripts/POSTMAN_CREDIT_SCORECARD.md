# Hướng dẫn test Credit Scorecard trên Postman

## Cấu hình cơ bản

### Base URL
```
http://118.69.41.95:8080/fineract-provider/api/v1
```

### Authentication
1. Lấy OAuth2 token từ Keycloak:
   - **URL**: `http://118.69.41.95:9000/realms/fineract/protocol/openid-connect/token`
   - **Method**: POST
   - **Content-Type**: `application/x-www-form-urlencoded`
   - **Body**:
     ```
     username=user1
     password=ClientTest123@
     client_id=community-app
     grant_type=password
     client_secret=real-client-secret-123
     ```
   - **Response**: Copy `access_token` từ response

2. Headers cho tất cả requests:
   ```
   Authorization: Bearer {access_token}
   Content-Type: application/json
   Fineract-Platform-TenantId: default
   Accept: application/json
   ```
   
   **⚠️ QUAN TRỌNG**: 
   - **Cả GET và POST đều cần đầy đủ các headers trên**
   - Thiếu `Content-Type` hoặc `Accept` sẽ gây lỗi **415 Unsupported Media Type**
   - Ngay cả GET request (không có body) vẫn phải có `Content-Type: application/json`

---

## Endpoint 1: Test Predict Credit Score (Không cần loan)

### Thông tin endpoint
- **Method**: `POST`
- **URL**: `{{baseUrl}}/creditScorecard/predict`
- **Mô tả**: Test trực tiếp ML service để predict credit score

### Request Body
```json
{
  "classifier": "RandomForestClassifier",
  "dataset": "german",
  "version": "0.0.1",
  "age": 35,
  "sex": "male",
  "job": "skilled",
  "housing": "own",
  "creditAmount": 5000.00,
  "duration": 24,
  "purpose": "car"
}
```

### Body mẫu khác
```json
{
  "age": 25,
  "sex": "female",
  "job": "unskilled",
  "housing": "rent",
  "creditAmount": 2000.50,
  "duration": 12,
  "purpose": "education"
}
```

### Lưu ý
- **QUAN TRỌNG**: Request body là bắt buộc và phải là JSON hợp lệ
- `classifier`, `dataset`, `version` là optional (có giá trị mặc định)
- Có thể dùng `creditAmount` hoặc `credit_amount` (snake_case)
- Ít nhất một field phải được cung cấp
- **Không được để body rỗng** - sẽ gây lỗi 400 Bad Request

### Response mẫu
```json
{
  "probability": 0.75,
  "label": "good",
  "requestId": "req-12345"
}
```

---

## Endpoint 2: Assess Credit Risk cho Loan

### Thông tin endpoint
- **Method**: `POST`
- **URL**: `{{baseUrl}}/creditScorecard/loans/{loanId}/assess`
- **Mô tả**: Đánh giá credit risk cho một loan cụ thể và lưu kết quả

### Path Parameters
- `loanId`: ID của loan cần assess (ví dụ: `1`, `2`, `100`)

### Request Body
**Không cần body** - endpoint này tự động extract features từ loan data

### Ví dụ
- **URL**: `http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/loans/1/assess`
- **Method**: `POST`
- **Headers**: (giống như trên)
- **Body**: (để trống)

### Response mẫu
```json
{
  "id": 1,
  "loanId": 1,
  "method": "ML",
  "classifier": "RandomForestClassifier",
  "mlScorecard": {
    "scorecardFields": {
      "age": 35,
      "sex": "male",
      "job": "skilled",
      "housing": "own",
      "creditAmount": 5000.00,
      "duration": 24,
      "purpose": "car"
    },
    "probability": 0.75,
    "label": "good",
    "requestId": "req-12345"
  }
}
```

---

## Endpoint 3: Lấy Scorecard của Loan

### Thông tin endpoint
- **Method**: `GET`
- **URL**: `{{baseUrl}}/creditScorecard/loans/{loanId}/scorecard`
- **Mô tả**: Lấy thông tin scorecard đã được assess cho một loan

### Path Parameters
- `loanId`: ID của loan (ví dụ: `1`, `2`, `100`)

### Request Body
**Không cần body** (GET request)

### Ví dụ
- **URL**: `http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/loans/1/scorecard`
- **Method**: `GET`
- **Headers**: (giống như trên)

### Response mẫu
```json
{
  "id": 1,
  "loanId": 1,
  "method": "ML",
  "classifier": "RandomForestClassifier",
  "mlScorecard": {
    "scorecardFields": {
      "age": 35,
      "sex": "male",
      "job": "skilled",
      "housing": "own",
      "creditAmount": 5000.00,
      "duration": 24,
      "purpose": "car"
    },
    "probability": 0.75,
    "label": "good",
    "requestId": "req-12345"
  }
}
```

---

## Endpoint 4: Lấy danh sách Scorecard Features

### Thông tin endpoint
- **Method**: `GET`
- **URL**: `{{baseUrl}}/creditScorecard/features`
- **Mô tả**: Lấy danh sách các features đã được định nghĩa

### Headers (QUAN TRỌNG)
```
Authorization: Bearer {access_token}
Content-Type: application/json
Accept: application/json
Fineract-Platform-TenantId: default
```

**⚠️ LƯU Ý**: Endpoint này yêu cầu cả `Content-Type` và `Accept` header, ngay cả với GET request. Thiếu header sẽ gây lỗi **415 Unsupported Media Type**.

### Query Parameters (Optional)
- `offset`: Số bản ghi bỏ qua (mặc định: 0)
- `limit`: Số bản ghi trả về (mặc định: 200)
- `orderBy`: Trường để sắp xếp
- `sortOrder`: `ASC` hoặc `DESC`

### Ví dụ
- **URL**: `http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/features?limit=10&offset=0`
- **Method**: `GET`
- **Headers**: 
  ```
  Authorization: Bearer {token}
  Content-Type: application/json
  Accept: application/json
  Fineract-Platform-TenantId: default
  ```

---

## Endpoint 5: Lấy chi tiết một Feature

### Thông tin endpoint
- **Method**: `GET`
- **URL**: `{{baseUrl}}/creditScorecard/features/{featureId}`
- **Mô tả**: Lấy chi tiết của một feature cụ thể

### Headers (QUAN TRỌNG)
```
Authorization: Bearer {access_token}
Content-Type: application/json
Accept: application/json
Fineract-Platform-TenantId: default
```

**⚠️ LƯU Ý**: Endpoint này yêu cầu cả `Content-Type` và `Accept` header, ngay cả với GET request.

### Path Parameters
- `featureId`: ID của feature

### Ví dụ
- **URL**: `http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/features/1`
- **Method**: `GET`
- **Headers**: 
  ```
  Authorization: Bearer {token}
  Content-Type: application/json
  Accept: application/json
  Fineract-Platform-TenantId: default
  ```

---

## Quy trình test đầy đủ

### Bước 1: Lấy OAuth2 Token
```
POST http://118.69.41.95:9000/realms/fineract/protocol/openid-connect/token
Content-Type: application/x-www-form-urlencoded

username=user1&password=ClientTest123@&client_id=community-app&grant_type=password&client_secret=real-client-secret-123
```

### Bước 2: Test Predict (Không cần loan)
**⚠️ LƯU Ý**: Phải có body JSON hợp lệ, không được để rỗng!

```
POST http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/predict
Authorization: Bearer {token}
Content-Type: application/json
Fineract-Platform-TenantId: default

{
  "age": 35,
  "sex": "male",
  "job": "skilled",
  "housing": "own",
  "creditAmount": 5000.00,
  "duration": 24,
  "purpose": "car"
}
```

**Lỗi thường gặp**: Nếu body rỗng hoặc null, sẽ nhận lỗi:
- `400 Bad Request: Request body is required...`
- `400 Bad Request: Invalid JSON format in request body...`

### Bước 3: Assess Loan (Nếu có loan ID)
```
POST http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/loans/1/assess
Authorization: Bearer {token}
Content-Type: application/json
Fineract-Platform-TenantId: default
```

### Bước 4: Lấy Scorecard của Loan
```
GET http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/loans/1/scorecard
Authorization: Bearer {token}
Content-Type: application/json
Accept: application/json
Fineract-Platform-TenantId: default
```

### Bước 5: Lấy danh sách Features
```
GET http://118.69.41.95:8080/fineract-provider/api/v1/creditScorecard/features?limit=10
Authorization: Bearer {token}
Content-Type: application/json
Accept: application/json
Fineract-Platform-TenantId: default
```

**⚠️ QUAN TRỌNG**: Với GET request, vẫn phải có header `Content-Type: application/json` và `Accept: application/json` để tránh lỗi 415.

---

## Lỗi thường gặp

### 401 Unauthorized
- Kiểm tra token còn hạn không
- Kiểm tra header `Authorization` có đúng format `Bearer {token}`

### 403 Forbidden
- User không có quyền `CREDIT_SCORECARD`
- Kiểm tra role của user

### 404 Not Found
- Loan ID không tồn tại
- Feature ID không tồn tại

### 400 Bad Request
- Body request không đúng format
- Body rỗng hoặc null (phải có ít nhất một field)
- JSON không hợp lệ
- Thiếu các field bắt buộc (ít nhất một feature field phải có)

### 415 Unsupported Media Type
- **Thiếu header `Content-Type: application/json`** (ngay cả với GET request)
- **Thiếu header `Accept: application/json`**
- Media type không được server hỗ trợ
- **Giải pháp**: Đảm bảo có đầy đủ headers:
  ```
  Content-Type: application/json
  Accept: application/json
  ```

### 500 Internal Server Error - Table doesn't exist
**Lỗi**: `Table 'fineract_default.m_credit_scorecard_feature' doesn't exist`

**Nguyên nhân**: Database migration chưa chạy - các bảng credit scorecard chưa được tạo.

**Giải pháp**:

1. **Kiểm tra migration đã được include chưa**:
   - File `0198_add_credit_scorecard_tables.xml` phải được include trong `changelog-tenant.xml`
   - Đã được thêm vào file changelog

2. **Restart Fineract container để chạy migration**:
   ```bash
   cd /home/movi/mobile-wallet/fineract
   
   # Restart container (migration sẽ tự động chạy khi khởi động)
   docker-compose restart fineract-1
   
   # Hoặc rebuild và restart
   docker-compose stop fineract-1
   docker-compose rm -f fineract-1
   docker-compose up -d fineract-1
   ```

3. **Kiểm tra logs để xác nhận migration đã chạy**:
   ```bash
   docker-compose logs fineract-1 | grep -i "credit_scorecard\|0198\|liquibase"
   ```

4. **Kiểm tra bảng đã được tạo** (nếu có quyền truy cập database):
   ```sql
   USE fineract_default;
   SHOW TABLES LIKE 'm_credit_scorecard%';
   ```

5. **Nếu migration không tự động chạy**, có thể cần chạy thủ công:
   - Fineract thường tự động chạy migration khi khởi động
   - Nếu không, kiểm tra cấu hình Liquibase trong `application.properties`

---

## Postman Collection Variables

Tạo các biến trong Postman:
- `baseUrl`: `http://118.69.41.95:8080/fineract-provider/api/v1`
- `keycloakUrl`: `http://118.69.41.95:9000`
- `tenantId`: `default`
- `accessToken`: (sẽ được set sau khi lấy token)

