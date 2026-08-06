# Tổng quan Model eKYC

Tài liệu này mô tả chi tiết về các thông tin (fields) được trích xuất từ mô hình eKYC (từ Căn cước công dân và ảnh khuôn mặt).

## 1. CCCD Mặt Trước (Front ID)
Mô hình xử lý CCCD mặt trước (`process_ocr`) sẽ thực hiện căn chỉnh góc ảnh (corner detection) và trích xuất các thông tin (từ 5 đến 7 trường dữ liệu tùy thuộc vào độ đầy đủ của OCR):

- **Số CCCD** (`idNumber`)
- **Họ và tên** (`fullName`)
- **Ngày sinh** (`dob`)
- **Giới tính** (`gender`)
- **Quốc tịch** (`nationality`)
- **Quê quán** (`birthplace`)
- **Nơi thường trú** (`address`)

## 2. CCCD Mặt Sau (Back ID)
Mô hình hỗ trợ xử lý 2 phiên bản của CCCD mặt sau (`process_ocr_back`):

### 2.1 Phiên bản mới (CCCD gắn chip / Mẫu mới)
Trích xuất được các thông tin sau:
- **Ngày cấp** (`issue_date`)
- **Ngày hết hạn** (`expiry_date`)
- **Nơi cấp / Nơi sinh** (`place_of_birth` - tuỳ thuộc vào format trên thẻ OCR)
- **Đặc điểm nhận dạng / Địa chỉ** (`address` - ghép từ address_1 và address_2)

### 2.2 Phiên bản cũ (CMND / CCCD mã vạch)
Nếu không trích xuất được theo cấu trúc phiên bản mới, mô hình sẽ fallback về phiên bản cũ và chỉ lấy ra được:
- **Ngày cấp** (`init_date`)

## 3. Xử lý Ảnh khuôn mặt (Portrait / Face Images)
Quá trình xử lý ảnh khuôn mặt được thực hiện rất chặt chẽ, lấy dữ liệu từ một chuỗi ảnh tĩnh (thường từ 1-10 ảnh tuỳ bước) để đảm bảo độ chính xác và tính sống (liveness).

### 3.1 Phát hiện và kiểm tra hướng mặt (Orientation Detection)
- Phát hiện khuôn mặt và kiểm tra xem mặt đang quay hướng nào: Trái (`left`), Phải (`right`), hay Chính diện (`center`).

### 3.2 So khớp khuôn mặt (Face Matching)
- Lọc ra khuôn mặt rõ nhất (có diện tích khung hình lớn nhất) từ danh sách các ảnh khuôn mặt được gửi lên.
- So khớp (Verify) khuôn mặt này với ảnh khuôn mặt được cắt ra từ **CCCD Mặt trước**.
- Trả về kết quả: `face_matching` (True/False).

### 3.3 Chống giả mạo - Liveness Detection (Hybrid)
Sử dụng phương pháp Hybrid Liveness, chia làm 3 lớp bảo vệ:
1. **Lớp 1: Anti-Spoofing (Silent Liveness)**
   - Sử dụng model MiniFASNet để phát hiện các cuộc tấn công hình ảnh (in ảnh trên giấy, chụp lại màn hình điện thoại/máy tính).
   - Trả về: `is_real` (Người thật hay giả) và `spoof_score` (Độ tin cậy).
2. **Lớp 2: Motion Check (Kiểm tra chuyển động)**
   - Trích xuất 5 điểm mốc (landmarks) trên khuôn mặt từ các khung hình khác nhau.
   - Phân tích sự thay đổi (variance) của các điểm mốc này để phát hiện các chuyển động vi mô tự nhiên của người thật (chẳng hạn như tay rung nhẹ).
   - Trả về: `has_motion` và `motion_variance`.
3. **Lớp 3: Face Matching**
   - Đảm bảo khuôn mặt vượt qua liveness check chính là khuôn mặt trên CCCD.

**Kết quả trả về cuối cùng của quá trình Liveness:**
- `liveness` (Xác thực người thật: True/False)
- `face_matching` (Khuôn mặt trùng khớp với CCCD: True/False)
- `spoof_score` (Điểm chống giả mạo)
- `motion_variance` (Chỉ số chuyển động vi mô)
- `frames_processed` (Số lượng khung hình đã xử lý)
