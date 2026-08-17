# eKYC Service

Dịch vụ Flask xử lý eKYC: OCR CCCD, face matching, liveness và phát hiện hướng khuôn mặt.

## Cách chạy khuyến nghị: Docker (không cần tạo virtual environment)

Bạn **không cần tạo `.venv` và không cần cài PyTorch/torchvision trên máy host**. Dockerfile đã cài toàn bộ dependency bằng Poetry bên trong container; Poetry được cấu hình `virtualenvs.create false` trong container.

### 1. Yêu cầu

- Docker Desktop đang chạy (Linux containers).
- Đứng tại thư mục root của repository `KLTN`.
- Thư mục model tồn tại tại `ekyc_service/ekyc/models/weights/`. Flow hiện tại ưu tiên `vggface2_int8.onnx`; `vggface2_weights.pt` chỉ là fallback của face verifier.

### 2. Build và start

Lần đầu (hoặc sau khi đổi dependency/Dockerfile):

```powershell
docker compose -f .\ekyc_service\docker-compose.yml up --build -d py-ekyc-service
```

Nếu đang đứng trong `ekyc_service/`, có thể dùng lệnh ngắn hơn:

```powershell
docker compose up --build -d py-ekyc-service
```

Các lần sau:

```powershell
docker compose -f .\ekyc_service\docker-compose.yml up -d py-ekyc-service
```

Kiểm tra container:

```powershell
docker compose -f .\ekyc_service\docker-compose.yml ps
docker compose -f .\ekyc_service\docker-compose.yml logs -f py-ekyc-service
```

Dịch vụ lắng nghe tại `http://127.0.0.1:8000`.

### 3. Health check

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/health-check
```

Kết quả thành công có dạng:

```json
{"status":"ok","version":"1.0.0"}
```

Lần khởi động đầu có thể mất thời gian vì Gunicorn preload model eKYC trước khi nhận request.

### 4. Kết nối với backend

Khi NestJS backend chạy trên host Windows, cấu hình trong `backend/.env`:

```env
EKYC_PROVIDER=remote
EKYC_BASE_URL=http://127.0.0.1:8000/api
```

Nếu NestJS cũng chạy trong Docker, cần cấu hình endpoint theo network Docker tương ứng thay vì dùng `127.0.0.1`.

### 5. Dừng dịch vụ

```powershell
docker compose -f .\ekyc_service\docker-compose.yml down
```

Không cần và không nên chạy `down -v` cho thao tác dừng thông thường.

## API chính

- `GET /api/health-check`
- `POST /api/ekyc/frontID`
- `POST /api/ekyc/backID`
- `POST /api/ekyc/detection`
- `POST /api/ekyc/liveness`
- `POST /api/ekyc-process`

Các endpoint xử lý ảnh nhận multipart form-data theo tên field được định nghĩa trong controller (`frontID`, `backID`, `portraitImages`, ...).

## Nếu không dùng Docker

Docker là cách chạy chính thức vì eKYC có dependency native/PyTorch nặng. `requirements_onnx.txt` **không phải** danh sách dependency đầy đủ để chạy toàn bộ Flask service.

Nếu bắt buộc chạy trên host, cần Python 3.11+, Poetry và cài toàn bộ dependency từ `pyproject.toml`/`poetry.lock`; đây là flow riêng và có thể cần thêm CMake/build tools. Với Docker, hoàn toàn không cần tạo virtual environment trên máy host.
