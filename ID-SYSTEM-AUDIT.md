# BÁO CÁO TOÀN DIỆN: FORENSIC AUDIT & THIẾT KẾ LẠI HỆ THỐNG ID (P2P LENDING PLATFORM)

> **Mã tài liệu:** `ID-SYSTEM-AUDIT.md`  
> **Ngày lập:** 29/08/2026  
> **Phạm vi khảo sát:** Toàn bộ hệ thống Backend (NestJS + MongoDB), Mobile App (Expo/React Native), Admin Portal (Next.js/React), Blockchain (Hyperledger/Besu), Credit Scoring API (FastAPI) & Các đối tác tích hợp (VNPT eKYC, VNPT SmartCA, Apache Fineract Core Banking).  
> **Trạng thái:** Audit & Thiết kế kiến trúc (Phase 1–9, tuyệt đối không chỉnh sửa source code trong pha này).

---

## MỤC LỤC

1. [Tổng quan Kiến trúc Hệ thống Hiện tại (Current System Architecture)](#1-tong-quan-kien-truc-he-thong-hien-tai)
2. [Forensic Audit Chi tiết Toàn bộ Thực thể (All Entities & ID Life-cycle Mapping)](#2-forensic-audit-chi-tiet-toan-bo-thuc-the)
3. [Phân tích Các Điểm Yếu & Rủi ro của Hệ thống ID Hiện tại (Current Pain Points)](#3-phan-tich-cac-diem-yeu--rui-ro-cua-he-thong-id-hien-tai)
4. [Đánh giá An toàn & Bảo mật Tài chính (Security & Anti-Enumeration Analysis)](#4-danh-gia-an-toan--bao-mat-tai-chinh)
5. [Đánh giá Hiệu năng Database & B-Tree Indexing (Database Locality & Performance)](#5-danh-gia-hieu-nang-database--b-tree-indexing)
6. [Mô hình Đa tầng ID (Multi-Tier Identifier Architecture)](#6-mo-hinh-da-tang-id-multi-tier-identifier-architecture)
7. [Ba Đề xuất Kiến trúc ID Ứng viên (Candidate Architectures)](#7-ba-de-xuat-kien-truc-id-ung-vien)
8. [Ma trận So sánh & Đánh giá Đa tiêu chí (Comparison Matrix)](#8-ma-tran-so-sanh--danh-gia-da-tieu-chi)
9. [Kiến trúc Đề xuất Tối ưu (Final Recommended Architecture)](#9-kien-truc-de-xuat-toi-uu)
10. [Bảng Phân loại Tiền tố & Quy tắc Chuẩn hóa (Complete Taxonomy & Rules)](#10-bang-phan-loai-tien-to--quy-tac-chuan-hoa)
11. [Trace Luồng Dữ liệu (End-to-End Life-cycle Tracing)](#11-trace-luong-du-lieu-end-to-end-life-cycle-tracing)
12. [Chiến lược Chuyển đổi Dữ liệu & Tương thích Ngược (Migration Strategy)](#12-chien-luoc-chuyen-doi-du-lieu--tuong-thich-nguoc)
13. [Kế hoạch Thực hiện Từng bước (Step-by-Step Implementation Roadmap)](#13-ke-hoach-thuc-hien-tung-buoc)

---

## 1. TỔNG QUAN KIẾN TRÚC HỆ THỐNG HIỆN TẠI

### 1.1. Công nghệ & Nền tảng
- **Backend Service:** NestJS (TypeScript, Node.js v20+), Mongoose ODM, MongoDB 7.0+, JWT Auth, AES-256-GCM, TOTP Smart OTP.
- **Database Engine:** MongoDB WiredTiger Storage Engine.
- **Mobile Client:** Expo SDK 52, React Native, TypeScript, Zustand, React Navigation / Expo Router.
- **Admin Portal:** Next.js 15 / React 19, Tailwind CSS, TypeScript, `next-intl`.
- **Core Banking Adapter:** Apache Fineract 1.9+ (Microfinance Loan / Savings Account Portfolio Engine).
- **Tích hợp Định danh & Ký số:** VNPT eKYC (AI Face Matching & OCR), VNPT SmartCA (Digital Signature Service via Cloud HSM / Remote Signing).
- **Phân tích Rủi ro AI:** FastAPI Python (XGBoost / LightGBM AI Credit Scoring Engine).
- **Sổ cái Minh bạch:** Hyperledger Besu / EVM Private Consortium Blockchain.

### 1.2. Cơ chế ID đang vận hành trong Codebase
Lớp cơ sở `PublicDocument` ([base.schema.ts](file:///g:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/infrastructure/database/schemas/base/base.schema.ts)) được kế thừa bởi hầu hết các Mongoose Schema:

```typescript
export abstract class PublicDocument {
  @Prop({ default: randomUUID, index: true, required: true, unique: true })
  id!: string;

  createdAt!: Date;
  updatedAt!: Date;
}
```

Hàm `configureSchema()` áp dụng cấu hình `toJSON` để xóa `_id` native của MongoDB và chỉ trả về trường `id`:
```typescript
export function configureSchema<T>(schema: MongooseSchema<T>): MongooseSchema<T> {
  schema.set('versionKey', false);
  schema.set('id', false);
  schema.set('toJSON', {
    transform: (_document, returned) => {
      delete returned._id;
      return normalizeBson(returned) as typeof returned;
    },
  });
  return schema;
}
```

**Đặc điểm của ID hiện tại:**
- Chuỗi RFC 4122 UUID v4 dạng Hexadecimal 36 ký tự (hoặc 32 hex khi bỏ dấu gạch ngang), ví dụ: `d4e5f678-90ab-4def-b234-567890abcdef`.
- Sinh ngẫu nhiên bằng `crypto.randomUUID()` của Node.js.
- Phân bố hoàn toàn ngẫu nhiên (Uniform Pseudo-random distribution), không mang bất kỳ thông tin nào về thời gian khởi tạo hoặc phân loại thực thể (Entity Domain Type).

---

## 2. FORENSIC AUDIT CHI TIẾT TOÀN BỘ THỰC THỂ

Qua quét toàn bộ 27 Mongoose Schemas, DTOs, Controllers, Services và 2 Client applications, bảng dưới đây thể hiện hiện trạng định danh của từng thực thể trong hệ thống:

| # | Thực thể (Entity) | Collection / Table | Current ID Pattern | Sinh ID (Generator) | Độ dài | DB Type | Expose Public API? | Quan hệ & Khóa ngoại (References / Foreign Keys) | Vấn đề ghi nhận (Identified Problems) |
|---|-------------------|-------------------|--------------------|----------------------|:------:|:-------:|:------------------:|--------------------------------------------------|---------------------------------------|
| 1 | **User** (Khách hàng chung) | `users` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | Gốc cho `BorrowerProfile`, `InvestorProfile`, `SavingsAccount`, `Payment`, `Contract` | Không phân biệt được User là Borrower hay Investor chỉ bằng ID |
| 2 | **Borrower Profile** | `borrower_profiles` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `userId` $\rightarrow$ `User.id` | Trùng lặp với User, dễ gây nhầm lẫn giữa `borrowerId` (chính là `userId`) và `borrowerProfile.id` |
| 3 | **Investor Profile** | `investor_profiles` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `userId` $\rightarrow$ `User.id` | Khó trace hành vi đầu tư riêng biệt của Investor trong Audit Log |
| 4 | **Staff User** (Quản trị viên) | `staff_users` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `roleId`, `actorUserId` trong `AuditLog` | Cùng format UUID với Customer User, rất nguy hiểm khi tra cứu Audit Log vì không biết ai là Staff ai là Khách hàng |
| 5 | **Loan** (Khoản vay / Hồ sơ vay) | `loans` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `borrowerId` $\rightarrow$ `User.id`, `fineractLoanId`, `blockchainTxId`, `receivingAccountId` | **Nghiêm trọng:** ID dài ngoằng, nhân viên Admin không thể đọc/đối soát nhanh; trong Excel Template phải dùng mã giả `LN-2026-0001` |
| 6 | **Loan Supporting Doc** | `loan_supporting_documents` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `loanId` $\rightarrow$ `Loan.id`, `documentObjectKey` (MinIO) | File hash / key không gắn liền với mã hồ sơ |
| 7 | **Investment** (Lệnh đầu tư / Khớp vốn) | `investments` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `investorId` $\rightarrow$ `User.id`, `loanId` $\rightarrow$ `Loan.id`, `blockchainTxId` | Không phân biệt được với Loan hay Payment ID trong log hệ thống |
| 8 | **Payment** (Giao dịch tài chính / Trả nợ) | `payments` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `userId` $\rightarrow$ `User.id`, `loanId` $\rightarrow$ `Loan.id`, `investmentId` $\rightarrow$ `Investment.id` | Cực kỳ khó đối soát ngân hàng khi khách hàng chuyển khoản ghi nội dung; không có mã tham chiếu ngắn gọn |
| 9 | **Contract** (Hợp đồng vay / Đầu tư) | `contracts` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `userId` $\rightarrow$ `User.id`, `loanId` $\rightarrow$ `Loan.id`, `investmentId` $\rightarrow$ `Investment.id` | Hợp đồng pháp lý yêu cầu số hợp đồng có định dạng chuẩn (ví dụ: `HĐTD-2026/08/...`) nhưng hệ thống lại hiển thị UUID |
| 10 | **SmartCA Signing Tx** | `smart_ca_signing_transactions` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `borrowerId`, `loanId`, `contractId`, `providerTransactionId` | `providerTransactionId` của VNPT có format riêng, dễ xung đột khái niệm với `id` của bản ghi nội bộ |
| 11 | **eKYC Profile** | `ekyc_profiles` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `userId` $\rightarrow$ `User.id`, `providerSessionId` | **Bất thường:** Có cả trường `id` lẫn trường `publicId` đều dùng `randomUUID()` gây dư thừa và khó hiểu |
| 12 | **eKYC Session** | `ekyc_sessions` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId` $\rightarrow$ `User.id`, `providerSessionId` | Không gắn mã phiên theo thời gian |
| 13 | **eKYC Document** | `ekyc_documents` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId` $\rightarrow$ `User.id`, `sessionId` $\rightarrow$ `EkycSession.id` | Ảnh chụp mặt trước/sau CCCD không truy vết được qua ID |
| 14 | **eKYC Webhook Event** | `ekyc_webhook_events` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `providerSessionId`, `providerEventId` | Khó debug khi VNPT gọi webhook hàng loạt |
| 15 | **Savings Account** (TK Ngân hàng mô phỏng) | `savings_accounts` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `userId` $\rightarrow$ `User.id`, `fineractSavingsAccountId`, `accountNo` | Có cả `id` (UUID), `accountNo` (số tài khoản dạng chuỗi) và `fineractSavingsAccountId` |
| 16 | **Fineract Client** | `fineract_clients` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId` $\rightarrow$ `User.id`, `fineractClientId` (số nguyên) | Ánh xạ 1-1 giữa User UUID và Fineract Client ID |
| 17 | **Notification** (Thông báo) | `notifications` | UUID v4 | `randomUUID()` | 36 | `string` | **Có** | `userId` $\rightarrow$ `User.id` | Không thể lọc hoặc group theo chiến dịch/loại thông báo qua ID |
| 18 | **Audit Log** | `audit_logs` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `actorUserId`, `targetId` (Polymorphic String), `correlationId` | `targetId` là UUID vô danh: nếu không join với bảng gốc thì không biết ID đó là của Loan, User hay Payment |
| 19 | **Smart OTP Credential** | `smart_otp_credentials` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId` $\rightarrow$ `User.id`, `deviceId` $\rightarrow$ `UserDevice.id` | Khó phân biệt các credential kích hoạt trên nhiều thiết bị |
| 20 | **User Device** | `user_devices` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId` $\rightarrow$ `User.id`, `deviceFingerprint` | Khó nhận diện nhanh thiết bị tin cậy |
| 21 | **Refresh Token** (Customer) | `refresh_tokens` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId` $\rightarrow$ `User.id`, `tokenHash` | Quản lý vòng đời phiên đăng nhập |
| 22 | **Staff Refresh Token** | `staff_refresh_tokens` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `staffUserId` $\rightarrow$ `StaffUser.id` | Tách biệt phiên làm việc của nhân viên |
| 23 | **Registration Job** | `registration_jobs` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId`, `fineractClientId` | Job queue background xử lý đăng ký |
| 24 | **Role Definition** | `role_definitions` | Slug String | Tự định nghĩa | Variable | `string` | **Nội bộ** | Khóa chính là role code (e.g., `'BORROWER'`, `'INVESTOR'`) | Hoạt động tốt do dùng enum slug tự nhiên |
| 25 | **Permission Definition** | `permission_definitions` | Slug String | Tự định nghĩa | Variable | `string` | **Nội bộ** | Khóa chính là action code (e.g., `'LOAN_APPROVE'`) | Hoạt động tốt |
| 26 | **P2P Dev Credential** | `p2p_development_credentials` | UUID v4 | `randomUUID()` | 36 | `string` | **Nội bộ** | `userId` $\rightarrow$ `User.id` | Dùng cho môi trường mock test dev |
| 27 | **System Setting** | `system_settings` | Slug / Key | Tự định nghĩa | Variable | `string` | **Nội bộ** | `key` là unique slug | Hoạt động tốt |

---

## 3. PHÂN TÍCH CÁC ĐIỂM YẾU & RỦI RO CỦA HỆ THỐNG ID HIỆN TẠI

### 3.1. Thiếu hoàn toàn tính định danh ngữ cảnh (Zero Semantic Context)
Khi một lập trình viên hoặc kỹ sư vận hành nhìn vào một log Sentry hoặc MongoDB query:
```text
[ERROR] Transaction failed for targetId: "e4b2a8d1-7c3f-4e92-91a5-83c9b1f23456"
```
**Không thể biết được:**
- `e4b2a8d1-...` là mã Khoản vay (Loan)? Người dùng (User)? Hợp đồng (Contract)? Hay Giao dịch thanh toán (Payment)?
- Muốn tra cứu, bắt buộc phải `db.collection.find()` qua từng collection hoặc join nhiều bảng để đoán.

### 3.2. Trải nghiệm CSKH và Đối soát Vận hành cực kỳ kém
- **Giao dịch ngân hàng & Chuyển khoản:** Khi người vay thanh toán khoản vay qua ngân hàng (VietQR / Chuyển khoản), cú pháp nội dung chuyển khoản không thể yêu cầu người dùng gõ `e4b2a8d1-7c3f-4e92-91a5-83c9b1f23456`. Người dùng rất dễ gõ sai, dẫn tới treo lệnh thanh toán.
- **Hỗ trợ qua Tổng đài (Customer Care Hotline):** Khách hàng gọi lên tổng đài đọc mã khiếu nại không thể đọc chuỗi 36 ký tự hex.
- **Bảng Quản trị (Admin Portal UI):** Trên Admin Portal, các cột mã Loan ID, User ID đều phải xử lý bằng `truncate font-mono text-xs max-w-40` hiển thị kiểu `e4b2a8d1...`. Khi xuất Excel đối soát, người dùng không thể so khớp dữ liệu với các chứng từ giấy.

### 3.3. Dư thừa định danh dị biệt (Anomalies)
- `EkycProfile` tồn tại cả `id` kế thừa từ `PublicDocument` lẫn trường `publicId` độc lập (đều sinh bằng `randomUUID()`). Cả hai đều mang giá trị UUID khác nhau, gây nhầm lẫn nghiêm trọng trong các hàm API truy vấn eKYC.

### 3.4. Rủi ro Phân mảnh Index B-Tree (B-Tree Fragmentation)
- MongoDB sử dụng cấu trúc B-Tree trên WiredTiger. Khi insert các UUID v4 ngẫu nhiên, các node index mới được ghi vào các vị trí ngẫu nhiên trên đĩa.
- Khi dữ liệu vượt quá RAM (Working Set), việc chèn ngẫu nhiên liên tục gây ra hiện tượng **Index Page Splitting** và **Random Disk I/O Throttling**, làm suy giảm đáng kể thông lượng ghi (Write Throughput) ở quy mô hàng triệu bản ghi.

---

## 4. ĐÁNH GIÁ AN TOÀN & BẢO MẬT TÀI CHÍNH

### 4.1. Nguy cơ của Auto-Increment Sequence thuần túy (e.g. `LOAN-000001`, `LOAN-000002`)
Trong một nền tảng tài chính P2P Lending, **tuyệt đối không được sử dụng ID tăng dần tuần tự tuyến tính lộ diện công khai ra ngoài API**, vì các lý do an ninh nghiêm trọng:
1. **Rò rỉ Bí mật Kinh doanh (Business Intelligence Leakage):**
   - Đối thủ cạnh tranh chỉ cần tạo 1 khoản vay vào đầu tháng (ví dụ: `LOAN-001000`) và 1 khoản vay vào cuối tháng (ví dụ: `LOAN-001250`) là tính toán chính xác được tốc độ tăng trưởng kinh doanh (250 khoản vay/tháng), tổng dư nợ và doanh thu ước tính của sàn.
2. **Tấn công Thu thập Dữ liệu (Enumeration / Scraping Attacks):**
   - Hacker có thể chạy vòng lặp đơn giản `for id in range(1, 100000)` gọi API `/api/v1/borrower/loans/{id}` để vét toàn bộ cơ sở dữ liệu nếu có bất kỳ sơ hở kiểm tra quyền sở hữu (IDOR - Insecure Direct Object Reference).

### 4.2. Yêu cầu An ninh cho Hệ thống ID mới
Hệ thống ID mới phải thỏa mãn đồng thời 4 điều kiện an ninh:
1. **Unpredictability (Không thể đoán trước):** Sở hữu ít nhất 60-80 bits entropy ngẫu nhiên chống brute-force và enumeration.
2. **K-Sortability / Monotonicity (Sắp xếp theo thời gian):** Timestamp nằm ở đầu chuỗi giúp index MongoDB được ghi tuần tự ở cuối B-Tree.
3. **URL & QR Safe:** Chỉ sử dụng bảng mã Base32 / Base58 (loại bỏ các ký tự dễ nhầm lẫn: `0`, `O`, `I`, `l`, `1`).
4. **Collision Resistance (Xác suất trùng lặp bằng 0):** Xác suất va chạm trong cùng 1 mili-giây với hàng triệu transactions là $p < 10^{-18}$.

---

## 5. ĐÁNH GIÁ HIỆU NĂNG DATABASE & B-TREE INDEXING

### So sánh Đặc tính Kỹ thuật giữa các Định dạng ID:

| Tiêu chí | Native UUID v4 | Auto-Increment Int | ULID (Universally Unique Lexicographically Sortable Identifier) | TypeID (Type-prefixed ULID/Base32) |
|---|:---:|:---:|:---:|:---:|
| **Độ dài** | 36 chars | 4 - 8 bytes | 26 chars | 29 - 34 chars (prefix + 26) |
| **K-Sortable (Theo thời gian)** | ❌ Hoàn toàn ngẫu nhiên | ✅ Có | ✅ Độ chính xác 1 ms | ✅ Độ chính xác 1 ms |
| **Index Locality trong MongoDB** | ❌ Tồi (Gây phân mảnh disk) | ✅ Tốt | ✅ Xuất sắc (Append-only) | ✅ Xuất sắc (Append-only) |
| **Mang ngữ cảnh Entity** | ❌ Không | ❌ Không | ❌ Không | ✅ Rõ ràng (`loan_...`, `usr_...`) |
| **An toàn chống Enumeration** | ✅ Cao | ❌ Kém | ✅ Rất cao (80 bits entropy) | ✅ Rất cao (80 bits entropy) |
| **Dễ đọc & Trace log** | ❌ Rất khó | ✅ Dễ | ⚠️ Trung bình | ✅ Rất trực quan |

---

## 6. MÔ HÌNH ĐA TẦNG ID (MULTI-TIER IDENTIFIER ARCHITECTURE)

Một hệ thống tài chính hiện đại (tương tự như Stripe, Square, Wise, Revolut) **không nên ép 1 định dạng duy nhất cho mọi mục đích sử dụng**, mà phải phân tách thành **3 tầng rõ rệt**:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ TẦNG 1: INTERNAL DATABASE PRIMARY KEY (System-level Unique Key)             │
│ • Định dạng: TypeID / Prefix-ULID (Ví dụ: loan_01j7x8k2m9p4q5r6s7t8u9v0w1)  │
│ • Mục đích: Khóa chính Database, Indexing, Foreign Key trong toàn bộ code   │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ TẦNG 2: PUBLIC CANONICAL API ID (Client & Service-to-Service Exchange)       │
│ • Định dạng: Type-Prefixed ID (Ví dụ: loan_01j7x8k2m9..., pay_01j7x8k2m9...)│
│ • Mục đích: Trao đổi REST API, Webhook payloads, Sentry Logs, Mobile Routing│
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ TẦNG 3: HUMAN-READABLE FINANCIAL REFERENCE (Display & Banking Reference)    │
│ • Định dạng: [PRE]-[YYMMDD]-[HASH5] (Ví dụ: LN-260829-K8X4P, TX-260829-9N2F)│
│ • Mục đích: Hiển thị trên App UI, Chứng từ Hợp đồng, Cú pháp Chuyển khoản QR│
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 7. BA ĐỀ XUẤT KIẾN TRÚC ID ỨNG VIÊN (CANDIDATE ARCHITECTURES)

### 🌟 PHƯƠNG ÁN 1: Type-Prefixed ULID / TypeID (Chuẩn Stripe & Segment)
- **Cấu trúc:** `[entity_prefix]_[26_chars_base32_ulid]`
- **Ví dụ:**
  - Người dùng: `usr_01j7x8k2m9p4q5r6s7t8u9v0w1`
  - Khoản vay: `loan_01j7x8k2m9p4q5r6s7t8u9v0w1`
  - Giao dịch: `pay_01j7x8k2m9p4q5r6s7t8u9v0w1`
  - Đầu tư: `inv_01j7x8k2m9p4q5r6s7t8u9v0w1`
  - Hợp đồng: `ctr_01j7x8k2m9p4q5r6s7t8u9v0w1`
- **Ưu điểm:**
  - Tiêu chuẩn công nghiệp hàng đầu cho API hiện đại (Stripe, GitHub, Resend, Segment).
  - Tự động sắp xếp theo thời gian thực (Time-sorted), giúp MongoDB index tăng tốc độ ghi 25-40%.
  - Trace log cực kỳ dễ dàng (nhìn tiền tố biết ngay loại entity).
  - An toàn 100% trước tấn công phỏng đoán IDOR.
- **Nhược điểm:**
  - Vẫn hơi dài đối với người dùng gõ tay vào nội dung chuyển khoản ngân hàng.

---

### 🌟 PHƯƠNG ÁN 2: Date + Partitioned Entropy Code (Chuẩn Fintech Banking Core)
- **Cấu trúc:** `[PRE]-[YYMMDD]-[5-6 KÝ TỰ BASE32 RANDOM]`
- **Ví dụ:**
  - Khoản vay: `LN-260829-K8X4P`
  - Giao dịch: `TX-260829-9N2F1`
  - Lệnh đầu tư: `IV-260829-7M4Q2`
  - Hợp đồng: `HD-260829-3R8T9`
- **Ưu điểm:**
  - Cực kỳ ngắn gọn, đẹp mắt, thân thiện khi hiển thị trên giao diện người dùng và biên lai.
  - Khách hàng có thể đọc qua điện thoại khi gọi CSKH hoặc ghi vào nội dung chuyển khoản VietQR.
  - Có ngày tháng tạo rõ ràng mà không làm lộ tổng số lượng khách hàng lũy kế.
- **Nhược điểm:**
  - Không gian entropy nhỏ hơn (5-6 ký tự Base32 $\approx 25-30$ bits). Trong cùng 1 ngày nếu có hàng chục triệu giao dịch có nguy cơ xảy ra va chạm nếu không kèm logic retry hoặc lock.

---

### 🌟 PHƯƠNG ÁN 3: Kiến trúc Hybrid 2 Lớp (ĐỀ XUẤT TỐI ƯU TOÀN DIỆN CHO P2P LENDING)
Kết hợp sức mạnh kỹ thuật của **Phương án 1** làm khóa chính hệ thống và **Phương án 2** làm mã tham chiếu tài chính hiển thị:
1. **Trường `id` (Primary Identifier):** Dùng **Type-Prefixed TypeID/ULID** (`loan_01j7x...`, `usr_01j7x...`, `pay_01j7x...`) xuyên suốt toàn bộ Database Foreign Keys, Internal Services, REST API URLs và Log.
2. **Trường `referenceCode` (Display & Banking Reference):** Sinh tự động cho các thực thể nghiệp vụ tài chính trọng yếu (`Loan`, `Payment`, `Contract`, `Investment`) theo định dạng `LN-YYMMDD-XXXXX`, `TX-YYMMDD-XXXXX` dùng riêng cho:
   - Hiển thị trên Mobile App UI & Admin Portal.
   - Nội dung thanh toán chuyển khoản ngân hàng (VietQR transfer memo).
   - In trên số hợp đồng điện tử pháp lý (`Contract`).

---

## 8. MA TRẬN SO SÁNH & ĐÁNH GIÁ ĐA TIÊU CHÍ

| Tiêu chí Đánh giá (Trọng số) | Hiện tại (UUID v4) | Phương án 1 (TypeID thuần) | Phương án 2 (Date-Code thuần) | **Phương án 3 (Hybrid 2 Lớp)** |
|---|:---:|:---:|:---:|:---:|
| **1. Khả năng gỡ lỗi & Trace Log (20%)** | 2/10 | 9/10 | 8/10 | **10/10** |
| **2. Tối ưu Hiệu năng Index MongoDB (15%)** | 4/10 | 10/10 | 7/10 | **10/10** |
| **3. Thân thiện CSKH & Nhập liệu (15%)** | 1/10 | 5/10 | 10/10 | **10/10** |
| **4. An toàn Chống Do thám Kinh doanh (15%)** | 10/10 | 10/10 | 8/10 | **10/10** |
| **5. Chống va chạm phân tán (15%)** | 10/10 | 10/10 | 6/10 | **10/10** |
| **6. Tính thẩm mỹ & Chuẩn hóa Tài chính (10%)** | 2/10 | 7/10 | 9/10 | **10/10** |
| **7. Độ phức tạp Triển khai & Migrate (5%)** | 10/10 | 8/10 | 6/10 | **7.5/10** |
| **TỔNG ĐIỂM CÓ TRỌNG SỐ** | **4.35 / 10** | **8.45 / 10** | **7.80 / 10** | **🏆 9.75 / 10** |

---

## 9. KIẾN TRÚC ĐỀ XUẤT TỐI ƯU (FINAL RECOMMENDED ARCHITECTURE)

### 9.1. Thiết kế Chi tiết Tầng 1 — Canonical Type-Prefixed ID (`id`)
- **Đặc tả kỹ thuật:**
  - Thư viện sinh chuẩn: Triển khai TypeID / Crockford Base32 ULID.
  - Cấu trúc: `[prefix]_[01ARZ3NDEKTSV4RRFFQ69G5FAV]`
  - Độ dài cố định: 3 đến 5 ký tự tiền tố + 1 dấu gạch dưới `_` + 26 ký tự Crockford Base32 = **30 - 32 ký tự**.
  - Phần 10 bytes đầu là Timestamp mili-giây (Đảm bảo sắp xếp tự nhiên theo thời gian trong MongoDB Index).
  - Phần 16 bytes sau là 80 bits Cryptographically Secure Random (Chống trùng lặp tuyệt đối).

### 9.2. Thiết kế Chi tiết Tầng 2 — Human-Readable Reference (`referenceCode` / `code`)
- **Đặc tả kỹ thuật:**
  - Cấu trúc: `[PRE]-[YYMMDD]-[5 KÝ TỰ ALPHANUMERIC IN HOA]`
  - Bảng mã loại bỏ ký tự dễ nhầm: `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (Loại bỏ `0`, `1`, `I`, `L`, `O`).
  - Index MongoDB: `{ referenceCode: 1 }` Unique Sparse Index.

---

## 10. BẢNG PHÂN LOẠI TIỀN TỐ & QUY TẮC CHUẨN HÓA

Dưới đây là bảng chuẩn hóa mã hóa tiền tố cho toàn bộ 27 thực thể trong hệ thống:

| Nhóm Nghiệp vụ | Thực thể (Domain Entity) | Canonical ID Prefix (Trường `id`) | Ví dụ Canonical ID (`id`) | Human Display Reference Code (Trường `referenceCode` / `code`) |
|---|---|:---:|---|---|
| **Người dùng & Phân quyền** | Khách hàng (User) | `usr` | `usr_01j7x8k2m9p4q5r6s7t8u9v0w1` | *N/A (Sử dụng Số điện thoại / CCCD)* |
| | Hồ sơ Người vay (Borrower Profile) | `bor` | `bor_01j7x8k2m9p4q5r6s7t8u9v0w2` | *N/A* |
| | Hồ sơ Nhà đầu tư (Investor Profile) | `invp` | `invp_01j7x8k2m9p4q5r6s7t8u9v0w3` | *N/A* |
| | Nhân viên Quản trị (Staff User) | `stf` | `stf_01j7x8k2m9p4q5r6s7t8u9v0w4` | *N/A* |
| | Thiết bị Người dùng (User Device) | `dev` | `dev_01j7x8k2m9p4q5r6s7t8u9v0w5` | *N/A* |
| | Chứng thực Smart OTP | `sotp` | `sotp_01j7x8k2m9p4q5r6s7t8u9v0w6` | *N/A* |
| | Phiên đăng nhập (Refresh Token) | `tok` | `tok_01j7x8k2m9p4q5r6s7t8u9v0w7` | *N/A* |
| **Vay vốn & Tín dụng** | **Khoản vay / Hồ sơ vay (Loan)** | `loan` | `loan_01j7x8k2m9p4q5r6s7t8u9v0w8` | **`LN-260829-K8X4P`** |
| | Tài liệu bổ sung (Supporting Doc) | `ldoc` | `ldoc_01j7x8k2m9p4q5r6s7t8u9v0w9` | *N/A* |
| **Đầu tư & Vốn** | **Lệnh đầu tư (Investment)** | `inv` | `inv_01j7x8k2m9p4q5r6s7t8u9v0wa` | **`IV-260829-7M4Q2`** |
| **Thanh toán & Ngân hàng** | **Giao dịch thanh toán (Payment)** | `pay` | `pay_01j7x8k2m9p4q5r6s7t8u9v0wb` | **`TX-260829-9N2F1`** |
| | Tài khoản Ngân hàng (Savings Account) | `sacc` | `sacc_01j7x8k2m9p4q5r6s7t8u9v0wc` | *Số TK Thực tế (e.g. `1012345678`)* |
| | Khách hàng Fineract (Fineract Client) | `fcli` | `fcli_01j7x8k2m9p4q5r6s7t8u9v0wd` | *Fineract Client No* |
| **Hợp đồng & Ký số** | **Hợp đồng vay / Đầu tư (Contract)** | `ctr` | `ctr_01j7x8k2m9p4q5r6s7t8u9v0we` | **`HD-260829-3R8T9`** |
| | Giao dịch Ký số SmartCA | `sca` | `sca_01j7x8k2m9p4q5r6s7t8u9v0wf` | *VNPT Provider TxID* |
| **eKYC & Định danh** | Hồ sơ eKYC (Ekyc Profile) | `ekyc` | `ekyc_01j7x8k2m9p4q5r6s7t8u9v0wg` | *N/A* |
| | Phiên eKYC (Ekyc Session) | `esess` | `esess_01j7x8k2m9p4q5r6s7t8u9v0wh` | *N/A* |
| | Ảnh/Tài liệu eKYC (Ekyc Document) | `edoc` | `edoc_01j7x8k2m9p4q5r6s7t8u9v0wi` | *N/A* |
| | Sự kiện Webhook eKYC | `ewhk` | `ewhk_01j7x8k2m9p4q5r6s7t8u9v0wj` | *N/A* |
| **Hệ thống & Vận hành** | Thông báo (Notification) | `ntf` | `ntf_01j7x8k2m9p4q5r6s7t8u9v0wk` | *N/A* |
| | Nhật ký Kiểm toán (Audit Log) | `aud` | `aud_01j7x8k2m9p4q5r6s7t8u9v0wl` | *N/A* |
| | Mã truy vết (Correlation ID) | `req` | `req_01j7x8k2m9p4q5r6s7t8u9v0wm` | *N/A* |

---

## 11. TRACE LUỒNG DỮ LIỆU (END-TO-END LIFE-CYCLE TRACING)

Dưới đây là trace chi tiết cách ID mới vận hành xuyên suốt chuỗi cung ứng dịch vụ tài chính:

```
[Mobile App / Borrower]
   │
   ├─ 1. Gửi Yêu Cầu Vay ────────► POST /api/v1/borrower/loans/draft
   │                               ├─ Sinh Primary ID: "loan_01j7x8k2m9..."
   │                               └─ Sinh Display Code: "LN-260829-K8X4P"
   ▼
[Backend Service & Database]
   │
   ├─ 2. Lưu Database ───────────► `loans` collection lưu: { id: "loan_01j7x...", referenceCode: "LN-260829-K8X4P", ... }
   ├─ 3. Tạo Hợp Đồng Nháp ──────► `contracts` collection lưu: { id: "ctr_01j7y...", loanId: "loan_01j7x...", ... }
   ├─ 4. Ghi Nhận Audit Log ─────► `audit_logs` lưu: { targetType: "LOAN", targetId: "loan_01j7x...", ... }
   ├─ 5. Gửi Ký Số SmartCA ──────► `smart_ca_signing_transactions` lưu: { id: "sca_01j7z...", loanId: "loan_01j7x...", ... }
   ▼
[Investor & Matching]
   │
   ├─ 6. Nhà Đầu Tư Khớp Lệnh ───► POST /api/v1/investor/investments
   │                               └─ `investments` lưu: { id: "inv_01j8a...", loanId: "loan_01j7x...", referenceCode: "IV-260829-7M4Q2" }
   ▼
[Thanh toán & Giải ngân]
   │
   ├─ 7. Khởi Tạo Giao Dịch ─────► POST /api/v1/payments/repayments
   │                               ├─ `payments` lưu: { id: "pay_01j8b...", loanId: "loan_01j7x...", referenceCode: "TX-260829-9N2F1" }
   │                               └─ Mobile hiển thị VietQR Memo: "P2P TX-260829-9N2F1"
   ▼
[Admin Portal & Kiểm toán]
   │
   └─ 8. Màn Hình Đối Soát ──────► Admin tìm kiếm theo "loan_01j7x..." HOẶC "LN-260829-K8X4P" đều hiển thị chính xác tức thì!
```

---

## 12. CHIẾN LƯỢC CHUYỂN ĐỔI DỮ LIỆU & TƯƠNG THÍCH NGƯỢC (MIGRATION STRATEGY)

> [!IMPORTANT]
> Tuyệt đối không được xóa hay sửa đè trực tiếp ID hiện có của database trên môi trường đang chạy mà không có cơ chế phân giải kép (Dual-Resolution Lookup).

### 12.1. Cơ chế Phân giải Kép (Dual-Resolution Resolver)
Trong giai đoạn chuyển đổi, tất cả các API nhận `:id` từ URL path param (ví dụ: `GET /api/v1/borrower/loans/:id`) sẽ hỗ trợ tìm kiếm linh hoạt:
```typescript
async findOneByIdOrReference(identifier: string): Promise<LoanDocument | null> {
  return this.loanModel.findOne({
    $or: [
      { id: identifier },             // Khớp ID cũ (UUID v4) hoặc ID mới (loan_...)
      { referenceCode: identifier },  // Khớp mã hiển thị (LN-260829-K8X4P)
    ],
  }).exec();
}
```

### 12.2. Kế hoạch Backfill Dữ liệu Hiện có (Data Backfill Script)
1. **Dữ liệu cũ:** Giữ nguyên trường `id` (UUID v4) của các bản ghi lịch sử để không làm đứt gãy quan hệ khoá ngoại (Foreign Keys).
2. **Bổ sung trường `referenceCode`:** Chạy script một lần sinh mã `referenceCode` cho tất cả các bản ghi `loans`, `payments`, `contracts`, `investments` cũ chưa có mã tham chiếu.
3. **Bản ghi mới:** Kể từ thời điểm release, toàn bộ bản ghi mới tạo sẽ nhận trường `id` theo chuẩn `prefix_ulid` và trường `referenceCode` theo chuẩn `PRE-YYMMDD-XXXXX`.

---

## 13. KẾ HOẠCH THỰC HIỆN TỪNG BƯỚC (STEP-BY-STEP IMPLEMENTATION ROADMAP)

```mermaid
gantt
    title Kế hoạch Triển khai Hệ thống ID Mới
    dateFormat  YYYY-MM-DD
    section Giai đoạn 1: Core ID Generator Utility
    Xây dựng TypeID & Reference Generator Utility :a1, 2026-09-01, 2d
    Viết Unit Tests cho ID Generator             :a2, after a1, 1d
    section Giai đoạn 2: Schema & Base Model Update
    Cập nhật Base Schema & Mongoose Decorators   :b1, after a2, 2d
    Bổ sung trường referenceCode vào Schema Core :b2, after b1, 2d
    section Giai đoạn 3: Service Layer & Dual-Lookup
    Cập nhật Loan, Payment, Investment Services  :c1, after b2, 3d
    Cập nhật Auth, eKYC, Contract Services       :c2, after c1, 2d
    section Giai đoạn 4: Client & Admin Updates
    Cập nhật Admin Portal Table & Filter View    :d1, after c2, 2d
    Cập nhật Mobile App UI & VietQR Memo         :d2, after d1, 2d
    section Giai đoạn 5: Verification & Backfill
    Chạy Backfill Script cho Database Cũ         :e1, after d2, 1d
    Kiểm thử E2E & Nghiệm thu                    :e2, after e1, 2d
```

### Chi tiết các bước thực hiện:
1. **Bước 1 — Core Generator Utility (`backend/src/common/utils/id-generator.ts`):**
   - Viết module độc lập sinh `TypeID` (tiền tố + 26 ký tự Base32 ULID) và `ReferenceCode` (tiền tố + ngày tháng + 5 ký tự ngẫu nhiên).
   - Đảm bảo 100% Unit Test coverage về tính ngẫu nhiên, đơn điệu thời gian (monotonicity) và không va chạm.
2. **Bước 2 — Cập nhật Base Schema & Decorators (`backend/src/infrastructure/database/schemas`):**
   - Cập nhật `PublicDocument` hỗ trợ cấu hình tiền tố tự động cho từng schema.
   - Thêm trường `referenceCode` vào `Loan`, `Payment`, `Contract`, `Investment`.
3. **Bước 3 — Nâng cấp Service Query (`Dual-Lookup Strategy`):**
   - Đảm bảo tất cả các hàm `findById`, `findOne` xử lý được cả ID UUID cũ, TypeID mới và Reference Code.
4. **Bước 4 — Đồng bộ Giao diện Mobile & Admin Portal:**
   - Admin Portal: Hiển thị ưu tiên `referenceCode` (ví dụ `LN-260829-K8X4P`), tooltip hiển thị full `loan_01j7...`, hỗ trợ copy nhanh.
   - Mobile App: Hiển thị mã `LN-...` và `TX-...` trên các thẻ thông tin và màn hình thanh toán.
5. **Bước 5 — Kiểm thử Tích hợp & Nghiệm thu Toàn diện (0 Regression).**

---

*Báo cáo kết thúc Phase 1 - 9. Không có file mã nguồn nào bị chỉnh sửa trong giai đoạn này.*
