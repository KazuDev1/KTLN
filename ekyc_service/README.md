# EKYC SERVICE NEW - Căn Cước Công Dân Mới (2024+)

## Overview

Dịch vụ eKYC thế hệ mới, được thiết kế để hỗ trợ **Căn cước công dân gắn chip mới (2024+)** với nhiều trường thông tin hơn so với phiên bản cũ.

## Các trường thông tin hỗ trợ

### Mặt trước CCCD mới:
| # | Trường | Mô tả |
|---|--------|--------|
| 1 | id_number | Số định danh cá nhân (12 số) |
| 2 | full_name | Họ và tên |
| 3 | date_of_birth | Ngày sinh |
| 4 | gender | Giới tính |
| 5 | nationality | Quốc tịch |
| 6 | place_of_origin | Quê quán |
| 7 | place_of_residence | Nơi thường trú |
| 8 | expiry_date | Ngày hết hạn |
| 9 | portrait | Ảnh chân dung (vùng ảnh) |
| 10 | card_type | Loại thẻ (căn cước / CCCD) |

### Mặt sau CCCD mới:
| # | Trường | Mô tả |
|---|--------|--------|
| 1 | personal_identification | Đặc điểm nhận dạng |
| 2 | issue_date | Ngày cấp |
| 3 | issuing_authority | Nơi cấp / Cơ quan cấp |
| 4 | expiry_date | Ngày hết hạn |
| 5 | mrz | Machine Readable Zone |
| 6 | qr_code | Mã QR (chứa thông tin mã hóa) |
| 7 | fingerprint_left | Vân tay trái |
| 8 | fingerprint_right | Vân tay phải |

## Tính năng

1. **OCR Mặt trước** - Nhận dạng đầy đủ 10 trường thông tin mặt trước
2. **OCR Mặt sau** - Nhận dạng 8 trường thông tin mặt sau + đọc QR code
3. **Face Recognition** - So khớp khuôn mặt giữa ảnh chân dung và ảnh trên CCCD
4. **Liveness Detection** - Phát hiện giả mạo (Anti-Spoofing + Motion Check)
5. **Face Orientation** - Phát hiện hướng khuôn mặt (thẳng, trái, phải, lên, xuống)
6. **QR Code Reader** - Đọc và giải mã QR code trên CCCD mới

## API Endpoints

| Method | Endpoint | Mô tả |
|--------|----------|--------|
| POST | `/api/ekyc/frontID` | OCR mặt trước CCCD |
| POST | `/api/ekyc/backID` | OCR mặt sau CCCD |
| POST | `/api/ekyc/detection` | Phát hiện hướng khuôn mặt |
| POST | `/api/ekyc-process` | Quy trình eKYC đầy đủ |
| POST | `/api/ekyc/liveness` | Hybrid Liveness Detection |
| POST | `/api/ekyc/qr-decode` | Đọc QR code từ CCCD |
| GET  | `/api/health-check` | Kiểm tra trạng thái service |

## Cấu trúc dự án

```
ekyc_service_new/
├── app.py                  # Flask app factory
├── blueprint.py            # API Blueprint & routes
├── container.py            # Dependency Injection container
├── wsgi.py                 # WSGI entry point
├── gunicorn_config.py      # Gunicorn configuration
├── Dockerfile              # Docker build
├── docker-compose.yml      # Docker Compose
├── pyproject.toml          # Poetry dependencies
├── Makefile                # Build commands
├── ekyc/                   # Core eKYC package
│   ├── common/             # Shared utilities
│   ├── controller/         # API controllers
│   ├── service/            # Business logic
│   ├── models/             # AI model definitions
│   └── utils/              # Helper functions
├── tools/                  # Training & utility tools
│   ├── training/           # YOLO training scripts
│   ├── convert_onnx.py     # ONNX conversion
│   └── label_studio/       # Labeling configs
└── tests/                  # Unit tests
```

## Training Models cho CCCD mới

### 1. Chuẩn bị dữ liệu
```bash
# Tạo cấu trúc thư mục training
python tools/training/prepare_dataset.py

# Label dữ liệu với Label Studio hoặc CVAT
# Export sang YOLO format
```

### 2. Train Corner Detection Model
```bash
python tools/training/train_corner_front.py
python tools/training/train_corner_back.py
```

### 3. Train Content Detection Model
```bash
python tools/training/train_content_front.py
python tools/training/train_content_back.py
```

### 4. Convert sang ONNX
```bash
python tools/convert_onnx.py --model corner_front --weights path/to/best.pt
python tools/convert_onnx.py --model content_front --weights path/to/best.pt
```

## Quick Start

```bash
# Development
make dev

# Production
make build
make up-d

# Test
make test
```

## Yêu cầu hệ thống
- Python 3.11+
- RAM: >= 4GB (khuyến nghị 8GB)
- Docker (optional)

@HDAMC - eKYC Service New Generation
