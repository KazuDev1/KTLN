# Hệ thống Tài khoản Kế toán (Chart of Accounts)
## Cho Nền tảng P2P Lending & BNPL tại Việt Nam

> **Tài liệu này tuân thủ:**
> - Thông tư 200/2014/TT-BTC - Chế độ kế toán doanh nghiệp
> - Thông tư 39/2016/TT-NHNN - Quy định về hoạt động cho vay của TCTD
> - Nghị định 87/2023/NĐ-CP - Về hoạt động Fintech Sandbox
> - Chuẩn mực kế toán Việt Nam (VAS)

---

## 1. Tổng quan Hệ thống Tài khoản

### 1.1 Nguyên tắc đánh số

| Đầu số | Loại tài khoản | Mô tả |
|--------|----------------|-------|
| **1xxx** | Tài sản (Assets) | Những gì doanh nghiệp sở hữu |
| **2xxx** | Nợ phải trả (Liabilities) | Nghĩa vụ với bên thứ 3 |
| **3xxx** | Vốn chủ sở hữu (Equity) | Vốn góp và lợi nhuận giữ lại |
| **4xxx** | Doanh thu (Revenue/Income) | Thu nhập từ hoạt động |
| **5xxx** | Chi phí (Expenses) | Chi phí hoạt động |

### 1.2 Đặc thù cho P2P Lending/BNPL

```
┌─────────────────────────────────────────────────────────────┐
│                    LUỒNG TIỀN CHÍNH                         │
├─────────────────────────────────────────────────────────────┤
│  INVESTOR ──> [Ví Đầu Tư] ──> [Escrow] ──> BORROWER         │
│                                   │                         │
│                                   ▼                         │
│  BORROWER ──> [Trả nợ] ──> [Escrow] ──> INVESTOR + Platform │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Bảng Tài khoản Chi tiết

### 2.1 TÀI SẢN (ASSETS) - Loại 1

#### 2.1.1 Tiền và Tương đương tiền

| Mã TK | Tên Tài khoản | Loại | Mô tả chi tiết | Mapping Fineract |
|-------|---------------|------|----------------|------------------|
| **1111** | Tiền mặt VNĐ | Asset | Tiền mặt tại quỹ công ty | - |
| **1121** | Tiền gửi Ngân hàng VNĐ | Asset | Tài khoản thanh toán tại NH | Fund Source |
| **1122** | Tiền gửi Ngân hàng ngoại tệ | Asset | Tài khoản ngoại tệ (USD) | - |
| **1131** | Tiền Escrow chờ giải ngân | Asset | Tiền từ Investor chờ match | Savings Control |
| **1132** | Tiền Escrow chờ phân phối | Asset | Tiền repayment chờ chia | Savings Control |

#### 2.1.2 Các khoản Cho vay

| Mã TK | Tên Tài khoản | Loại | Mô tả chi tiết | Mapping Fineract |
|-------|---------------|------|----------------|------------------|
| **1311** | Dư nợ gốc - P2P Lending | Asset | Tổng tiền gốc User đang nợ (P2P) | Loan Portfolio |
| **1312** | Dư nợ gốc - BNPL | Asset | Tổng tiền gốc BNPL đang nợ | Loan Portfolio |
| **1313** | Dư nợ gốc - Vay tiêu dùng | Asset | Khoản vay tiêu dùng lớn | Loan Portfolio |
| **1321** | Lãi phải thu - P2P | Asset | Lãi đã tính chưa thu (Accrual) | Interest Receivable |
| **1322** | Lãi phải thu - BNPL | Asset | Lãi BNPL chưa thu | Interest Receivable |
| **1331** | Phí phải thu | Asset | Phí dịch vụ chưa thu | Fees Receivable |
| **1332** | Phí phạt phải thu | Asset | Tiền phạt chậm trả chưa thu | Penalties Receivable |

#### 2.1.3 Dự phòng Rủi ro Tín dụng

> **Theo Thông tư 11/2021/TT-NHNN** - Phân loại nợ và trích lập dự phòng

| Mã TK | Tên Tài khoản | Loại | Tỷ lệ trích lập | Mô tả |
|-------|---------------|------|-----------------|-------|
| **1391** | Dự phòng nợ Nhóm 1 (Đủ tiêu chuẩn) | Asset (Contra) | 0% | Nợ trong hạn, đánh giá tốt |
| **1392** | Dự phòng nợ Nhóm 2 (Cần chú ý) | Asset (Contra) | 5% | Quá hạn 10-30 ngày |
| **1393** | Dự phòng nợ Nhóm 3 (Dưới tiêu chuẩn) | Asset (Contra) | 20% | Quá hạn 31-90 ngày |
| **1394** | Dự phòng nợ Nhóm 4 (Nghi ngờ) | Asset (Contra) | 50% | Quá hạn 91-180 ngày |
| **1395** | Dự phòng nợ Nhóm 5 (Có khả năng mất vốn) | Asset (Contra) | 100% | Quá hạn >180 ngày |

#### 2.1.4 Tài sản khác

| Mã TK | Tên Tài khoản | Loại | Mô tả |
|-------|---------------|------|-------|
| **1411** | Tạm ứng nhân viên | Asset | Chi phí chờ quyết toán |
| **1421** | Chi phí trả trước ngắn hạn | Asset | Bảo hiểm, thuê văn phòng trả trước |
| **1511** | Tài sản cố định hữu hình | Asset | Máy tính, thiết bị |
| **1531** | Tài sản cố định vô hình | Asset | Phần mềm, bản quyền |

---

### 2.2 NỢ PHẢI TRẢ (LIABILITIES) - Loại 2

#### 2.2.1 Nghĩa vụ với Nhà đầu tư (P2P)

| Mã TK | Tên Tài khoản | Loại | Mô tả chi tiết | Mapping Fineract |
|-------|---------------|------|----------------|------------------|
| **2111** | Ví Nhà đầu tư - Tiền gửi | Liability | Số dư ví Investor chưa đầu tư | Savings Control |
| **2112** | Ví Nhà đầu tư - Tiền lãi | Liability | Lãi chờ rút của Investor | Interest Payable |
| **2113** | Ví Nhà đầu tư - Tiền gốc hoàn | Liability | Gốc đã thu chờ Investor rút | Savings Control |
| **2121** | Lãi phải trả Nhà đầu tư | Liability | Lãi đã tính chưa chi trả | Interest Payable |

#### 2.2.2 Nghĩa vụ với Merchant (BNPL)

| Mã TK | Tên Tài khoản | Loại | Mô tả chi tiết | Mapping Fineract |
|-------|---------------|------|----------------|------------------|
| **2211** | Phải trả Merchant - Chờ thanh toán | Liability | Tiền hàng BNPL chờ T+1, T+3 | - |
| **2212** | Phải trả Merchant - Đã đối soát | Liability | Đã xác nhận, chờ chuyển | - |
| **2221** | Hoa hồng Merchant phải trả | Liability | % chiết khấu từ Merchant | - |

#### 2.2.3 Tài khoản Trung gian & Khác

| Mã TK | Tên Tài khoản | Loại | Mô tả | Mapping Fineract |
|-------|---------------|------|-------|------------------|
| **2311** | Tiền thừa khách hàng | Liability | User trả dư, chờ hoàn | Overpayment Liability |
| **2312** | Tiền tạm giữ | Liability | Chờ xác minh nguồn | Suspense |
| **2411** | Thuế GTGT phải nộp | Liability | VAT 10% trên phí dịch vụ | - |
| **2412** | Thuế TNDN phải nộp | Liability | Thuế thu nhập DN 20% | - |
| **2421** | Phải trả người lao động | Liability | Lương, thưởng nhân viên | - |
| **2431** | Phải trả khác | Liability | Các khoản khác | - |

---

### 2.3 VỐN CHỦ SỞ HỮU (EQUITY) - Loại 3

| Mã TK | Tên Tài khoản | Loại | Mô tả |
|-------|---------------|------|-------|
| **3111** | Vốn góp của chủ sở hữu | Equity | Vốn điều lệ đăng ký |
| **3112** | Thặng dư vốn cổ phần | Equity | Phần vượt mệnh giá |
| **3211** | Quỹ dự phòng tài chính | Equity | Trích 5% lợi nhuận sau thuế |
| **3212** | Quỹ đầu tư phát triển | Equity | Trích từ lợi nhuận |
| **3311** | Lợi nhuận chưa phân phối | Equity | Lợi nhuận tích lũy |
| **3312** | Lợi nhuận năm nay | Equity | Kết quả kinh doanh hiện tại |

---

### 2.4 DOANH THU (REVENUE) - Loại 4

#### 2.4.1 Doanh thu từ Hoạt động Cho vay

| Mã TK | Tên Tài khoản | Loại | Thuế suất | Mô tả | Mapping Fineract |
|-------|---------------|------|-----------|-------|------------------|
| **4111** | Thu lãi cho vay P2P | Income | Miễn VAT | Lãi từ khoản vay P2P | Interest Income |
| **4112** | Thu lãi cho vay BNPL | Income | Miễn VAT | Lãi từ BNPL (nếu có) | Interest Income |
| **4113** | Thu lãi quá hạn | Income | Miễn VAT | Lãi phạt chậm trả | Interest Income |

#### 2.4.2 Doanh thu từ Phí dịch vụ

| Mã TK | Tên Tài khoản | Loại | Thuế suất | Mô tả | Mapping Fineract |
|-------|---------------|------|-----------|-------|------------------|
| **4211** | Phí hồ sơ vay | Income | VAT 10% | Phí xử lý hồ sơ | Fee Income |
| **4212** | Phí quản lý khoản vay | Income | VAT 10% | Phí hàng tháng | Fee Income |
| **4213** | Phí giải ngân | Income | VAT 10% | Phí chuyển tiền | Fee Income |
| **4221** | Phí nền tảng từ Investor | Income | VAT 10% | % phí trên lãi Investor | Fee Income |
| **4222** | Phí nền tảng từ Borrower | Income | VAT 10% | % phí trên khoản vay | Fee Income |
| **4231** | Hoa hồng từ Merchant | Income | VAT 10% | % chiết khấu BNPL | Fee Income |

#### 2.4.3 Doanh thu từ Phạt

| Mã TK | Tên Tài khoản | Loại | Mô tả | Mapping Fineract |
|-------|---------------|------|-------|------------------|
| **4311** | Thu phạt chậm trả | Income | Tiền phạt theo quy định | Penalty Income |
| **4312** | Thu phạt tất toán sớm | Income | Phạt trả trước hạn (nếu có) | Penalty Income |

#### 2.4.4 Doanh thu khác

| Mã TK | Tên Tài khoản | Loại | Mô tả |
|-------|---------------|------|-------|
| **4411** | Thu lãi tiền gửi ngân hàng | Income | Lãi từ tài khoản thanh toán |
| **4412** | Thu hồi nợ đã xóa sổ | Income | Thu lại nợ xấu đã write-off |
| **4421** | Thu nhập khác | Income | Các khoản thu khác |

---

### 2.5 CHI PHÍ (EXPENSES) - Loại 5

#### 2.5.1 Chi phí Hoạt động Tín dụng

| Mã TK | Tên Tài khoản | Loại | Mô tả | Mapping Fineract |
|-------|---------------|------|-------|------------------|
| **5111** | Chi phí lãi trả Nhà đầu tư | Expense | Lãi phải trả Investor | - |
| **5121** | Chi phí trích lập dự phòng | Expense | Dự phòng rủi ro tín dụng | Provision Expense |
| **5131** | Xóa nợ không thu hồi được | Expense | Write-off nợ xấu | Losses Written Off |

#### 2.5.2 Chi phí Hoạt động

| Mã TK | Tên Tài khoản | Loại | Mô tả |
|-------|---------------|------|-------|
| **5211** | Chi phí nhân sự | Expense | Lương, BHXH, thưởng |
| **5212** | Chi phí thuê văn phòng | Expense | Tiền thuê, điện nước |
| **5213** | Chi phí khấu hao TSCĐ | Expense | Khấu hao thiết bị, phần mềm |
| **5221** | Chi phí Marketing | Expense | Quảng cáo, khuyến mãi |
| **5222** | Chi phí phát triển sản phẩm | Expense | R&D, phát triển ứng dụng |
| **5231** | Chi phí cổng thanh toán | Expense | Phí VNPAY, MoMo, ZaloPay |
| **5232** | Chi phí SMS/OTP | Expense | Phí tin nhắn xác thực |
| **5233** | Chi phí eKYC | Expense | Phí xác minh danh tính |
| **5241** | Chi phí pháp lý | Expense | Luật sư, thu hồi nợ |
| **5242** | Chi phí kiểm toán | Expense | Kiểm toán độc lập |
| **5251** | Chi phí tài chính khác | Expense | Phí ngân hàng, chuyển tiền |

---

## 3. Mapping Fineract Chi tiết

### 3.1 Loan Product - P2P Lending

```yaml
Loan Product: P2P Loan Do An
Accounting Rule: Accrual (Periodic)

Mapping:
  Fund Source:              1121 - Tiền gửi Ngân hàng VNĐ
  Loan Portfolio:           1311 - Dư nợ gốc P2P Lending
  Interest Receivable:      1321 - Lãi phải thu P2P
  Fees Receivable:          1331 - Phí phải thu
  Penalties Receivable:     1332 - Phí phạt phải thu
  
  Interest Income:          4111 - Thu lãi cho vay P2P
  Fee Income:               4211 - Phí hồ sơ vay
  Penalty Income:           4311 - Thu phạt chậm trả
  
  Losses Written Off:       5131 - Xóa nợ không thu hồi được
  Overpayment Liability:    2311 - Tiền thừa khách hàng
```

### 3.2 Loan Product - BNPL

```yaml
Loan Product: BNPL Installment
Accounting Rule: Cash

Mapping:
  Fund Source:              1131 - Tiền Escrow chờ giải ngân
  Loan Portfolio:           1312 - Dư nợ gốc BNPL
  Interest Receivable:      1322 - Lãi phải thu BNPL
  Fees Receivable:          1331 - Phí phải thu
  Penalties Receivable:     1332 - Phí phạt phải thu
  
  Interest Income:          4112 - Thu lãi cho vay BNPL
  Fee Income:               4231 - Hoa hồng từ Merchant
  Penalty Income:           4311 - Thu phạt chậm trả
  
  Losses Written Off:       5131 - Xóa nợ không thu hồi được
  Overpayment Liability:    2311 - Tiền thừa khách hàng
```

### 3.3 Savings Product - Ví Nhà đầu tư

```yaml
Savings Product: Tai Khoan Dau Tu
Accounting Rule: Cash

Mapping:
  Savings Control:          2111 - Ví Nhà đầu tư - Tiền gửi
  Savings Reference:        1131 - Tiền Escrow chờ giải ngân
  Interest Payable:         2121 - Lãi phải trả Nhà đầu tư
  Interest Expense:         5111 - Chi phí lãi trả Nhà đầu tư
```

---

## 4. Luồng Ghi sổ Chi tiết (Journal Entries)

### 4.1 Kịch bản: Khoản vay P2P 10.000.000 VND, lãi 12%/năm, 12 tháng

#### Bước 1: Investor nạp tiền vào ví (10.000.000 VND)

```
Nợ (Dr): 1121 - Tiền gửi NH         10.000.000
Có (Cr): 2111 - Ví Nhà đầu tư       10.000.000
```

#### Bước 2: Investor đặt lệnh đầu tư → Match với Borrower

```
Nợ (Dr): 2111 - Ví Nhà đầu tư       10.000.000
Có (Cr): 1131 - Escrow chờ giải ngân 10.000.000
```

#### Bước 3: Giải ngân cho Borrower

```
Nợ (Dr): 1311 - Dư nợ gốc P2P       10.000.000
Có (Cr): 1131 - Escrow              10.000.000

(Tiền thực tế chuyển vào tài khoản Borrower)
Nợ (Dr): 1131 - Escrow              10.000.000
Có (Cr): 1121 - Tiền gửi NH         10.000.000
```

#### Bước 4: Ghi nhận lãi dồn tích hàng tháng (100.000 VND/tháng)

```
Nợ (Dr): 1321 - Lãi phải thu P2P      100.000
Có (Cr): 4111 - Thu lãi cho vay P2P   100.000
```

#### Bước 5: Borrower trả nợ kỳ 1 (Gốc 833.333 + Lãi 100.000 = 933.333 VND)

```
# Tiền vào Escrow
Nợ (Dr): 1132 - Escrow chờ phân phối   933.333
Có (Cr): 1311 - Dư nợ gốc P2P          833.333
Có (Cr): 1321 - Lãi phải thu P2P       100.000

# Phân phối cho Investor (sau khi trừ phí platform 10%)
# Lãi Investor nhận: 100.000 * 90% = 90.000
# Phí Platform: 100.000 * 10% = 10.000

Nợ (Dr): 1132 - Escrow                 833.333
Có (Cr): 2113 - Ví Investor (gốc)      833.333

Nợ (Dr): 1132 - Escrow                  90.000
Có (Cr): 2112 - Ví Investor (lãi)       90.000

Nợ (Dr): 1132 - Escrow                  10.000
Có (Cr): 4221 - Phí nền tảng Investor   10.000
```

#### Bước 6: Borrower trả trễ, bị phạt 50.000 VND

```
# Ghi nhận phạt
Nợ (Dr): 1332 - Phí phạt phải thu       50.000
Có (Cr): 4311 - Thu phạt chậm trả       50.000

# Khi Borrower đóng tiền phạt
Nợ (Dr): 1132 - Escrow                  50.000
Có (Cr): 1332 - Phí phạt phải thu       50.000
```

#### Bước 7: Trích lập dự phòng rủi ro (Nợ nhóm 2 - 5%)

```
# Dư nợ còn lại: 9.166.667 VND → Dự phòng 5% = 458.333 VND
Nợ (Dr): 5121 - Chi phí trích lập DP    458.333
Có (Cr): 1392 - Dự phòng nợ Nhóm 2      458.333
```

#### Bước 8: Xóa nợ xấu (Nợ nhóm 5 - Quá 180 ngày)

```
# Giả sử dư nợ còn 5.000.000 không thu được

# Hoàn nhập dự phòng đã trích
Nợ (Dr): 1395 - Dự phòng nợ Nhóm 5    5.000.000
Có (Cr): 5121 - Hoàn nhập DP          5.000.000

# Ghi nhận xóa nợ
Nợ (Dr): 5131 - Xóa nợ không thu hồi  5.000.000
Có (Cr): 1311 - Dư nợ gốc P2P         5.000.000
```

---

## 5. Báo cáo Tài chính

### 5.1 Bảng Cân đối Kế toán (Balance Sheet)

```
┌─────────────────────────────────────────────────────────────┐
│                   TÀI SẢN (ASSETS)                          │
├─────────────────────────────────────────────────────────────┤
│ I. Tài sản ngắn hạn                                         │
│    1. Tiền và tương đương tiền (1111, 1121, 1131, 1132)     │
│    2. Các khoản cho vay ngắn hạn (1311, 1312, 1313)         │
│    3. Lãi và phí phải thu (1321, 1322, 1331, 1332)          │
│    4. Trừ: Dự phòng rủi ro (-)(1391-1395)                   │
│                                                              │
│ II. Tài sản dài hạn                                         │
│    1. Tài sản cố định (1511, 1531)                          │
│    2. Chi phí trả trước dài hạn                             │
├─────────────────────────────────────────────────────────────┤
│              NỢ PHẢI TRẢ (LIABILITIES)                      │
├─────────────────────────────────────────────────────────────┤
│ I. Nợ ngắn hạn                                              │
│    1. Nghĩa vụ với Nhà đầu tư (2111, 2112, 2113, 2121)      │
│    2. Phải trả Merchant (2211, 2212)                        │
│    3. Tiền thừa khách hàng (2311)                           │
│    4. Thuế phải nộp (2411, 2412)                            │
│    5. Phải trả khác (2421, 2431)                            │
├─────────────────────────────────────────────────────────────┤
│              VỐN CHỦ SỞ HỮU (EQUITY)                        │
├─────────────────────────────────────────────────────────────┤
│ I. Vốn góp (3111, 3112)                                     │
│ II. Các quỹ (3211, 3212)                                    │
│ III. Lợi nhuận giữ lại (3311, 3312)                         │
└─────────────────────────────────────────────────────────────┘
```

### 5.2 Báo cáo Kết quả Hoạt động Kinh doanh (P&L)

```
┌─────────────────────────────────────────────────────────────┐
│ 1. Doanh thu hoạt động                                      │
│    - Thu lãi cho vay (4111, 4112, 4113)                     │
│    - Thu phí dịch vụ (4211-4231)                            │
│    - Thu phạt (4311, 4312)                                  │
├─────────────────────────────────────────────────────────────┤
│ 2. Chi phí hoạt động                                        │
│    - Chi phí lãi trả Investor (5111)                        │
│    - Chi phí trích lập dự phòng (5121)                      │
│    - Chi phí xóa nợ (5131)                                  │
├─────────────────────────────────────────────────────────────┤
│ 3. Lợi nhuận gộp = (1) - (2)                                │
├─────────────────────────────────────────────────────────────┤
│ 4. Chi phí quản lý doanh nghiệp                             │
│    - Chi phí nhân sự (5211)                                 │
│    - Chi phí vận hành (5212-5251)                           │
├─────────────────────────────────────────────────────────────┤
│ 5. Lợi nhuận trước thuế = (3) - (4)                         │
│ 6. Thuế TNDN (20%)                                          │
│ 7. LỢI NHUẬN SAU THUẾ = (5) - (6)                           │
└─────────────────────────────────────────────────────────────┘
```

---

## 6. Checklist Tuân thủ Pháp lý

### 6.1 Yêu cầu Ngân hàng Nhà nước

- [ ] Đăng ký Sandbox Fintech (Nghị định 87/2023/NĐ-CP)
- [ ] Báo cáo định kỳ NHNN về dư nợ, nợ xấu
- [ ] Tuân thủ lãi suất trần (không quá 20%/năm theo BLDS 2015)
- [ ] Công khai phí, lãi suất trên hợp đồng

### 6.2 Yêu cầu Thuế

- [ ] Xuất hóa đơn VAT cho phí dịch vụ
- [ ] Kê khai thuế GTGT hàng tháng/quý
- [ ] Nộp thuế TNDN 20% trên lợi nhuận
- [ ] Báo cáo tài chính năm qua kiểm toán

### 6.3 Yêu cầu Kế toán

- [ ] Áp dụng đúng Thông tư 200/2014/TT-BTC
- [ ] Trích lập dự phòng theo Thông tư 11/2021/TT-NHNN
- [ ] Lưu trữ chứng từ tối thiểu 10 năm
- [ ] Báo cáo tài chính được kiểm toán độc lập

---

## 7. Script Setup GL Accounts (Fineract API)

> Xem file: `setup-gl-accounts.ps1` trong thư mục scripts

```powershell
# Ví dụ tạo GL Account qua API
$glAccount = @{
    name = "Dư nợ gốc P2P Lending"
    glCode = "1311"
    disabled = $false
    manualEntriesAllowed = $true
    type = 1  # 1=Asset, 2=Liability, 3=Equity, 4=Income, 5=Expense
    usage = 1  # 1=Detail, 2=Header
    description = "Tổng tiền gốc User đang nợ qua P2P"
}

Invoke-RestMethod -Uri "$FineractUrl/glaccounts" -Method POST -Headers $headers -Body ($glAccount | ConvertTo-Json)
```

---

## Phụ lục: Tham chiếu Pháp lý

| Văn bản | Nội dung |
|---------|----------|
| Thông tư 200/2014/TT-BTC | Chế độ kế toán doanh nghiệp |
| Thông tư 39/2016/TT-NHNN | Hoạt động cho vay TCTD |
| Thông tư 11/2021/TT-NHNN | Phân loại nợ, trích lập dự phòng |
| Nghị định 87/2023/NĐ-CP | Cơ chế thử nghiệm Fintech |
| Bộ luật Dân sự 2015 | Điều 468 - Lãi suất vay |
| Luật Kế toán 2015 | Nguyên tắc kế toán |

---

*Tài liệu được tạo: 2026-01-13*
*Phiên bản: 1.0*
