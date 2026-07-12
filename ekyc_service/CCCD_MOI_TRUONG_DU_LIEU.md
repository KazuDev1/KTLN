# CĂN CƯỚC CÔNG DÂN MỚI (CCCD 2024+) - DANH SÁCH ĐẦY ĐỦ 23 TRƯỜNG
## Từ file `ekyc_service_new/ekyc/common/card_config.py`

### 🎯 **MẶT TRƯỚC - 11 TRƯỜNG** (`NEW_FRONT_CONTENT_CLASSES`)
```
0. id_number           - Số định danh cá nhân (12 chữ số)
1. full_name           - Họ và tên
2. date_of_birth       - Ngày sinh (DD/MM/YYYY)
3. gender              - Giới tính (Nam/Nữ)
4. nationality         - Quốc tịch (Việt Nam)
5. place_of_origin     - Quê quán
6. place_of_residence  - Nơi thường trú (dòng 1)
7. place_of_residence_2- Nơi thường trú (dòng 2)
8. expiry_date         - Có giá trị đến (NEW trên mặt trước)
9. portrait            - Vùng ảnh chân dung
10. card_type          - Loại thẻ (CĂN CƯỚC CÔNG DÂN)
```

### 🔙 **MẶT SAU - 12 TRƯỜNG** (`NEW_BACK_CONTENT_CLASSES`)
```
0. personal_identification  - Đặc điểm nhận dạng
1. issue_date               - Ngày cấp
2. issuing_authority        - Nơi cấp / Cơ quan cấp (NEW)
3. expiry_date              - Ngày hết hạn  
4. mrz                      - Machine Readable Zone
5. qr_code                  - QR Code vùng (NEW)
6. fingerprint_left         - Vân tay trái
7. fingerprint_right        - Vân tay phải
8. address_line_1           - Nơi đăng ký khai sinh (dòng 1)
9. address_line_2           - Nơi đăng ký khai sinh (dòng 2)
10. place_of_birth          - Nơi sinh
11. date_of_birth_back      - Ngày sinh (cross-check)
```

### ⚙️ **API Response Fields**
**Mặt trước:** `id_number, full_name, date_of_birth, gender, nationality, place_of_origin, place_of_residence, expiry_date`

**Mặt sau:** `personal_identification, issue_date, issuing_authority, expiry_date, place_of_birth, address`

### 🚫 **Không OCR (Image regions)**
```
portrait, qr_code, fingerprint_left, fingerprint_right
top_left, top_right, bottom_left, bottom_right (corners)
```

### ✅ **So sánh với CCCD cũ:**
```
CCCD CŨ: 7-8 trường mặt trước
CCCD MỚI: 11+12 = 23 trường (+ expiry_date, qr_code, issuing_authority...)
```

**File này được tạo từ `card_config.py` - config YOLOv5 classes cho CCCD mới!**

