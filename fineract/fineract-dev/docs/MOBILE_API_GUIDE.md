# Hướng dẫn Tích hợp API Chấm điểm Tín dụng cho Mobile App

Tài liệu này hướng dẫn cách gọi API từ ứng dụng di động để thực hiện chấm điểm tín dụng (Credit Scoring) và lấy thông tin khoản vay.

## 1. Authentication (Xác thực)

Mobile App sử dụng cơ chế xác thực Basic Auth hoặc OAuth2 của Fineract.
**Header:** `Authorization: Basic <base64_encoded_credentials>`
**Header:** `Fineract-Platform-TenantId: default` (hoặc tenantID tương ứng)

## 2. API Chấm điểm Tín dụng (Credit Scoring)

### 2.1. Đánh giá rủi ro (Assess Credit Risk)

API này dùng để gửi dữ liệu và yêu cầu hệ thống chấm điểm cho một khoản vay cụ thể. Kết quả sẽ được lưu vào lịch sử.

**Endpoint:** `POST /fineract-provider/api/v1/creditScorecard/loans/{loanId}/assess`

**Query Parameters:**
*   `scoringMethod`: Phương pháp chấm điểm.
    *   `ml`: Mô hình Học máy (Vietnam Bank Churn V3).
    *   `digital`: Digital Footprint (Dữ liệu hành vi).
    *   `ruleBased`: Theo quy tắc (Rule-based).

#### a. Chấm điểm Digital Footprint (Dữ liệu hành vi)

Sử dụng khi có dữ liệu từ thiết bị di động.

**Request:**
`POST /fineract-provider/api/v1/creditScorecard/loans/{loanId}/assess?scoringMethod=digital`

**Body (JSON):**
```json
{
  "battery_level": 85,          // % Pin (0-100)
  "submission_hour": 14,        // Giờ gửi đơn (0-23)
  "connection_type": "wifi",    // 'wifi', '4g', '3g'
  "location_match": "true",     // 'true' hoặc 'false' (Khớp GPS/IP)
  "device_score": 80            // Điểm thiết bị (nếu có, 0-100)
}
```

#### b. Chấm điểm Học máy (ML - Vietnam V3)

Sử dụng dữ liệu nhân khẩu học và tài chính.

**Request:**
`POST /fineract-provider/api/v1/creditScorecard/loans/{loanId}/assess?scoringMethod=ml`

**Body (JSON):**
```json
{
  "age": 35,
  "gender": "male",             // 'male', 'female'
  "occupation": "Nhân viên văn phòng", // Xem danh sách nghề nghiệp bên dưới
  "monthly_ir": 20000000,       // Thu nhập hàng tháng (VND)
  "balance": 50000000           // Số dư trung bình (VND)
}
```

*Danh sách nghề nghiệp hỗ trợ:* `IT/Developer`, `Nhân viên văn phòng`, `Bác sĩ/Y tá`, `Giáo viên`, `Chủ Doanh nghiệp nhỏ`, `Công nhân`, `Tài xế`, `Nhân viên bán lẻ`, `Nhân viên tiếp thị`, `Nội trợ/Sinh viên`.

### 2.2. Lấy Lịch sử Chấm điểm

API này trả về danh sách các lần chấm điểm của một khoản vay.

**Endpoint:** `GET /fineract-provider/api/v1/creditScorecard/loans/{loanId}/scorecard`

**Response (JSON Array):**
```json
[
  {
    "id": 15,
    "loanId": 102,
    "userId": 1,
    "createdOn": [2024, 5, 20, 14, 30, 0], // Mảng ngày giờ [Năm, Tháng, Ngày, Giờ, Phút, Giây]
    "scoringMethod": "ml",
    "mlScorecard": {
      "predictedRisk": "low",     // 'low', 'medium', 'high'
      "accuracy": 0.85,           // Độ chính xác (0.0 - 1.0)
      "creditScore": 750
    }
  },
  {
    "id": 14,
    "loanId": 102,
    "scoringMethod": "digital",
    "mlScorecard": {
        "predictedRisk": "high",
        "creditScore": 420
    }
  }
]
```

## 3. Lấy Thông tin Khoản vay (Loan Details)

**Endpoint:** `GET /fineract-provider/api/v1/loans/{loanId}`

**Response (JSON):**
```json
{
  "id": 102,
  "accountNo": "000000102",
  "status": {
    "id": 100,
    "code": "loanStatusType.active",
    "value": "Active",
    "active": true
  },
  "principal": 50000000,
  "approvedPrincipal": 50000000,
  "termFrequency": 12,
  "termPeriodFrequencyType": {
    "value": "Months"
  },
  "clientId": 50,
  "clientName": "Nguyen Van A",
  "loanProductId": 2,
  "loanProductName": "Personal Loan V3"
}
```

## 4. Quy trình Tích hợp Gợi ý

1.  **Mobile App**: Người dùng điền đơn vay hoặc bấm nút "Check Score".
2.  **Mobile App**: Thu thập dữ liệu thiết bị (Pin, Giờ, IP/GPS...).
3.  **Mobile App**: Gọi API `assess (method=digital)` với dữ liệu thiết bị.
4.  **Mobile App**: Gọi API `assess (method=ml)` với thông tin user nhập (Thu nhập, Nghề nghiệp...).
5.  **Server**: Trả về kết quả rủi ro.
6.  **Mobile App**: Hiển thị kết quả hoặc chuyển hướng luồng duyệt vay dựa trên `predictedRisk`.
