# PERA — P2P Lending Platform

Đồ án tốt nghiệp xây dựng nền tảng cho vay ngang hàng (P2P), gồm ứng dụng cho người vay và nhà đầu tư, cổng quản trị, API nghiệp vụ và các dịch vụ tích hợp tài chính.

## Mục lục

- [Giới thiệu](#giới-thiệu)
- [Chức năng](#chức-năng)
- [Công nghệ](#công-nghệ)
- [Kiến trúc](#kiến-trúc)
- [Cấu trúc repository](#cấu-trúc-repository)
- [Chuẩn bị môi trường](#chuẩn-bị-môi-trường)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [Cấu hình môi trường](#cấu-hình-môi-trường)
- [API và bảo mật](#api-và-bảo-mật)
- [Luồng nghiệp vụ](#luồng-nghiệp-vụ)
- [Blockchain](#blockchain)
- [Kiểm thử](#kiểm-thử)
- [Triển khai và vận hành](#triển-khai-và-vận-hành)
- [Trạng thái và giới hạn](#trạng-thái-và-giới-hạn)
- [Tài liệu tham khảo](#tài-liệu-tham-khảo)

## Giới thiệu

PERA kết nối người vay với nhà đầu tư và hỗ trợ quản lý hồ sơ vay, góp vốn, hợp đồng, thanh toán và thông tin khoản vay. Backend điều phối nghiệp vụ và tích hợp với các dịch vụ chuyên biệt; mỗi dịch vụ vẫn có cấu hình, dữ liệu và trạng thái vận hành riêng.

Phạm vi repository gồm ứng dụng di động, cổng quản trị, NestJS API, dịch vụ eKYC, dịch vụ dự đoán rủi ro tín dụng, Apache Fineract và mạng Hyperledger Fabric. Fabric lưu bằng chứng giao dịch được chọn, không thay thế cơ sở dữ liệu nghiệp vụ hoặc Core Banking.

Đối tượng sử dụng gồm người vay, nhà đầu tư và nhân viên quản trị. Đây là repository đồ án/MVP; source code không tự chứng minh một môi trường triển khai đã sẵn sàng cho production.

## Chức năng

### Người vay

- Đăng ký, đăng nhập, quản lý phiên và thông tin tài khoản.
- Gửi giấy tờ định danh để eKYC; backend gọi dịch vụ eKYC từ xa.
- Khai báo hồ sơ, xem trước lịch trả, bổ sung tài liệu và theo dõi thẩm định.
- Xem, ký hợp đồng bằng chữ ký viết tay; luồng ký SmartCA của VNPT còn bị chặn ở bước hoàn tất chữ ký PDF.
- Theo dõi lịch thanh toán, trả góp và tạo yêu cầu tất toán sớm.

### Nhà đầu tư

- Duyệt cơ hội cho vay, đầu tư và theo dõi danh mục.
- Cấu hình đầu tư tự động, quản lý tài khoản tiết kiệm và theo dõi dòng tiền.
- Tạo yêu cầu chuyển nhượng hoặc tất toán khoản đầu tư theo các luồng hiện có.
- Xác nhận giao dịch nhạy cảm bằng Smart OTP/PIN khi nghiệp vụ yêu cầu.

### Nhân viên và quản trị viên

- Xem dashboard, danh sách người vay, nhà đầu tư, eKYC, hồ sơ vay và hợp đồng.
- Theo dõi thanh toán, yêu cầu tất toán, giao dịch cần đối soát và báo cáo.
- Quản lý người dùng nội bộ, vai trò, quyền, cấu hình, tài liệu và nhật ký kiểm toán.
- Tìm kiếm toàn cục trong các nhóm dữ liệu được backend cho phép.

Các màn hình chỉ hiển thị nghiệp vụ; quyền truy cập dữ liệu và thao tác được kiểm tra tại API.

### Dịch vụ tích hợp

- eKYC xử lý OCR CCCD, so khớp khuôn mặt và kiểm tra liveness.
- Dịch vụ `credit_scoring_api` dự đoán xác suất vỡ nợ. Backend dùng kết quả để hỗ trợ thẩm định; mô hình không tự quyết định phê duyệt.
- Apache Fineract cung cấp tích hợp Core Banking cho sản phẩm, lịch trả và giao dịch tài chính. Backend có adapter phát triển và adapter HTTP tới Fineract.
- Hyperledger Fabric cung cấp ledger và lịch sử bất biến cho các bằng chứng được ghi on-chain.

## Công nghệ

| Thành phần | Công nghệ đã xác nhận trong source | Vai trò |
| --- | --- | --- |
| Backend | NestJS 11, TypeScript, Mongoose 9 | API, xác thực và điều phối nghiệp vụ |
| Cơ sở dữ liệu backend | MongoDB 7 trong Compose cục bộ | Dữ liệu người dùng, hồ sơ, nghiệp vụ và audit |
| Ứng dụng di động | React Native 0.86, Expo 57 | Ứng dụng người vay và nhà đầu tư |
| Admin Portal | Next.js 16, React 19, TypeScript | Giao diện nhân viên và quản trị |
| eKYC | Flask, Python 3.11+, PyTorch, ONNX và thư viện xử lý ảnh | OCR, khuôn mặt và liveness |
| Chấm điểm rủi ro | FastAPI, scikit-learn, XGBoost | Dự đoán xác suất vỡ nợ |
| Core Banking | Apache Fineract; cấu hình backend hỗ trợ adapter HTTP | Tài khoản, sản phẩm và lịch nghiệp vụ tài chính |
| Blockchain | Hyperledger Fabric 2.5.14, Node.js chaincode và Fabric Gateway | Bằng chứng nghiệp vụ và lịch sử ledger |
| Lưu trữ tệp | MinIO qua AWS S3 SDK | Lưu tệp riêng tư như eKYC, hợp đồng, tài liệu vay |
| Chạy dịch vụ local | Docker Compose theo từng module | MongoDB, MinIO, eKYC, Fabric và các cấu hình Fineract riêng |

Các phiên bản ở bảng phản ánh manifest, dependency hoặc Compose được kiểm tra trong repository; chúng không mô tả phiên bản đang chạy trên một máy chủ cụ thể.

## Kiến trúc

Ứng dụng di động và Admin Portal gọi NestJS API. Backend lưu dữ liệu nghiệp vụ trong MongoDB và gọi các adapter bên ngoài khi luồng tương ứng cần đến. Cơ sở dữ liệu của Fineract độc lập với MongoDB của backend.

```mermaid
flowchart LR
    Mobile[Ứng dụng di động<br/>Expo / React Native]
    Admin[Admin Portal<br/>Next.js]
    API[Backend API<br/>NestJS /api/v1]
    Mongo[(MongoDB)]
    MinIO[(MinIO<br/>Object Storage)]
    EKYC[eKYC Service<br/>Flask]
    Score[Loan Risk API<br/>FastAPI]
    Fineract[Apache Fineract<br/>Core Banking]
    Gateway[Fabric REST Gateway]
    Fabric[Hyperledger Fabric<br/>Peers / Orderer / CouchDB]

    Mobile -->|HTTPS/HTTP API + JWT| API
    Admin -->|HTTPS/HTTP API + JWT| API
    API --> Mongo
    API --> MinIO
    API -->|HTTP adapter| EKYC
    API -->|HTTP adapter, khi bật| Score
    API -->|HTTP adapter hoặc adapter phát triển| Fineract
    API -->|HTTP, khi bật| Gateway
    Gateway -->|Fabric Gateway / gRPC| Fabric
```

Sơ đồ mô tả ranh giới có trong source; không khẳng định các dịch vụ đã được cấu hình hoặc đang hoạt động cùng lúc.

## Cấu trúc repository

```text
KLTN/ (các module chính)
├── backend/                 NestJS API, tích hợp, scripts và test
├── mobile/                  Ứng dụng Expo/React Native
├── admin-portal/            Next.js Admin Portal
├── blockchain/              Fabric chaincode, Gateway và mạng local
├── ekyc_service/            Flask eKYC và Docker Compose riêng
├── credit_scoring_api/      FastAPI dự đoán rủi ro tín dụng
├── fineract/
│   ├── fineract-dev/        Source Apache Fineract và cấu hình local
│   └── fineract-s-dev/      Dịch vụ scorecard Django đi kèm repository
├── api_smartCA/             Postman collections cho API SmartCA
├── docs/                    Tài liệu kiến trúc và luồng nghiệp vụ
└── README.md
```

`credit_scoring_api` và `fineract-s-dev` là hai thành phần riêng. Không suy ra một thành phần đang gọi thành phần kia chỉ từ tên thư mục.

## Chuẩn bị môi trường

- Git, Node.js, npm và PowerShell trên Windows.
- Docker Desktop với Docker Compose cho MongoDB, MinIO, eKYC và Fabric local.
- Python 3.11+ cho eKYC và các dịch vụ Python; một số model eKYC cần tài nguyên RAM và file trọng số riêng.
- Java 21+ và Gradle wrapper nếu cần build hoặc chạy source Apache Fineract.
- Android Emulator/thiết bị Android cho ứng dụng di động. Expo Go không bao gồm mọi native module; một số chức năng yêu cầu development build.

Repository không khai báo một phiên bản Node.js dùng chung ở root. Các `package.json` của từng module là nguồn để xác nhận yêu cầu riêng; cài dependency trong đúng thư mục bằng npm. Không có package manifest ở root để cài toàn bộ monorepo bằng một lệnh.

## Cài đặt và chạy

### Chạy Backend và MongoDB

Các lệnh dưới đây khởi động MongoDB 7 dạng replica set cục bộ. Chúng không xóa volume hay dữ liệu hiện có.

```powershell
cd backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env } else { Write-Host ".env đã tồn tại; giữ nguyên và kiểm tra thủ công." }
npm ci
docker compose up -d mongo mongo-init
docker compose ps
npm run start:dev
```

Mở `http://localhost:3000/api/docs` để xem Swagger nếu `SWAGGER_ENABLED=true` và `SWAGGER_PATH=docs`. Compose Backend có thêm service `minio`; chỉ khởi động khi đã cấu hình các biến MinIO khớp giữa `backend/.env` và Compose:

```powershell
docker compose up -d minio
```

Mẫu Backend chọn adapter phát triển cho identity và Fineract, eKYC từ xa và chấm điểm HTTP. Hãy đọc [backend/.env.example](backend/.env.example), thay placeholder bằng giá trị của môi trường cục bộ và khởi động các dịch vụ tương ứng trước khi chạy những luồng cần chúng. Không dùng adapter phát triển hoặc thông tin mẫu cho production. Không chạy script reset, seed hoặc migration như một bước khởi động thông thường.

### Chạy Admin Portal

```powershell
cd admin-portal
if (-not (Test-Path .env.local)) { Set-Content .env.local "NEXT_PUBLIC_API_BASE_URL=http://localhost:3000" } else { Write-Host ".env.local đã tồn tại; giữ nguyên và kiểm tra thủ công." }
npm ci
npm run dev
```

Mở `http://localhost:3001`. Đặt `NEXT_PUBLIC_API_BASE_URL` trỏ tới Backend, ví dụ `http://localhost:3000`. Cổng `3001` được khai báo trong script `dev` của Admin Portal.

### Chạy ứng dụng di động

```powershell
cd mobile
if (-not (Test-Path .env)) { Copy-Item .env.example .env } else { Write-Host ".env đã tồn tại; giữ nguyên và kiểm tra thủ công." }
npm ci
npm start
```

Đặt `EXPO_PUBLIC_API_BASE_URL` tới địa chỉ Backend mà emulator hoặc thiết bị có thể truy cập. `localhost` trên điện thoại là chính điện thoại đó, không phải máy chạy Backend. Dùng địa chỉ mạng phát triển phù hợp với thiết bị của bạn. Sau khi Expo mở, chọn thiết bị hoặc emulator theo hướng dẫn của Expo CLI.

### Chạy eKYC

eKYC được cấu hình bằng Compose riêng. Trước khi khởi động, chuẩn bị model weights mà service yêu cầu trong `ekyc_service/ekyc/models/weights/`.

```powershell
docker compose -f .\ekyc_service\docker-compose.yml up --build -d py-ekyc-service
docker compose -f .\ekyc_service\docker-compose.yml ps
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/health-check
```

Backend dùng `EKYC_PROVIDER=remote` và `EKYC_BASE_URL=https://facerec.fusiondream.tech/api` để gọi eKYC server. Endpoint health của server trả HTTP 200. Để chạy dịch vụ eKYC cục bộ thay thế, đổi `EKYC_BASE_URL` sang địa chỉ local; xem [hướng dẫn eKYC](ekyc_service/README.md) để biết model và API chi tiết.

### Chạy dịch vụ chấm điểm rủi ro

```powershell
cd credit_scoring_api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn src.main:app --host 127.0.0.1 --port 8001
```

Backend cần `CREDIT_SCORING_PROVIDER=http`, URL API và internal API key trùng với cấu hình service. `/health` chỉ xác nhận process; `/ready` cần model, encoder và metadata phù hợp. Các artifact mô hình không được lưu trong Git; nếu chưa có chúng, service chưa sẵn sàng chấm điểm.

### Chạy Apache Fineract

Repository có source và nhiều Compose file trong `fineract/fineract-dev/`. Tài liệu module yêu cầu Java 21+ khi build; Compose phát triển dùng MariaDB riêng và yêu cầu Loki Docker logging plugin. Sau khi đọc [tài liệu phát triển Fineract](fineract/fineract-dev/README.md), có thể dùng cấu hình development như sau:

```powershell
cd fineract/fineract-dev
.\gradlew.bat :fineract-provider:jibDockerBuild -x test
docker compose -f docker-compose-development.yml up -d
docker compose -f docker-compose-development.yml ps
```

Backend chỉ dùng Fineract thật khi chọn `FINERACT_PROVIDER=fineract` và cấu hình đúng tenant, credentials, account ID, charge ID cùng các giá trị bắt buộc. Các giá trị này phụ thuộc môi trường, không thể lấy mặc định từ MongoDB hoặc adapter phát triển.

### Chạy Fabric local

Fabric là bước tùy chọn. Cần Docker Desktop, Docker Compose và Git Bash; cần cấu hình CouchDB password trước. `start.sh` có thể tạo network, channel và triển khai chaincode, vì vậy chỉ chạy khi bạn chủ động muốn dựng môi trường ledger cục bộ và đã kiểm tra Compose/configuration:

```bash
cd blockchain
if [ ! -f network/compose/.env ]; then cp network/compose/.env.example network/compose/.env; else echo "network/compose/.env đã tồn tại; giữ nguyên và kiểm tra thủ công."; fi
# Thay placeholder P2P_COUCHDB_PASSWORD bằng giá trị local riêng.
bash scripts/start.sh
```

Không chạy script reset để khởi động thông thường. Hướng dẫn riêng trong [Blockchain README](blockchain/README.md) mô tả việc dừng network và giữ ledger volumes.

## Cấu hình môi trường

Các file `.env.example` có trong Git là danh sách cấu hình theo thành phần; root không có một `.env.example` chung. Với thành phần có file mẫu, sao chép trong đúng thư mục; riêng Admin Portal tạo `.env.local` theo hướng dẫn phía trên. Tự điền giá trị local và không commit `.env`, token, password, khóa ký hoặc service-account JSON.

| Thành phần | File mẫu | Nhóm biến chính |
| --- | --- | --- |
| Backend | [`backend/.env.example`](backend/.env.example) | `MONGODB_*`, `JWT_SECRET`, `IDENTITY_PROVIDER`, `FINERACT_*`, `EKYC_*`, `CREDIT_SCORING_*`, `BLOCKCHAIN_*`, `MINIO_*`, Firebase và SmartCA |
| Admin Portal | Tạo `.env.local` theo hướng dẫn ở trên | `NEXT_PUBLIC_API_BASE_URL` |
| Mobile | [`mobile/.env.example`](mobile/.env.example) | `EXPO_PUBLIC_API_BASE_URL` |
| Fabric Gateway | [`blockchain/gateway/.env.example`](blockchain/gateway/.env.example) | Bearer token phía Gateway; identity và port được truyền khi chạy service |
| Fabric network | [`blockchain/network/.env.example`](blockchain/network/.env.example) | Phiên bản Fabric/CouchDB, channel và chaincode |
| Fabric Compose | [`blockchain/network/compose/.env.example`](blockchain/network/compose/.env.example) | `P2P_COUCHDB_PASSWORD` |

Backend `.env.example` có giá trị development/placeholder để minh họa cấu hình; không sao chép các giá trị đó sang môi trường chia sẻ hoặc production. Đặc biệt, các credentials mẫu, Firebase private key, SmartCA secret, internal API key, MongoDB và MinIO secret phải được thay bằng secret riêng. Mobile chỉ nhận URL API; không đưa secret backend vào biến `EXPO_PUBLIC_*`.

## API và bảo mật

Backend đặt global prefix `api` và bật URI versioning với phiên bản mặc định `1`; API nghiệp vụ có dạng `/api/v1/...`. Swagger mặc định được cấu hình tại `http://localhost:3000/api/docs`; đường dẫn và trạng thái bật/tắt phụ thuộc `SWAGGER_PATH` và `SWAGGER_ENABLED`.

Các nhóm API gồm xác thực, borrower, investor, hồ sơ vay, hợp đồng, thanh toán, eKYC, Fineract, Blockchain, thông báo và `/staff/*` cho Admin Portal. Hãy dùng Swagger đang chạy để xem route, DTO và schema cụ thể thay vì dựa vào tên module.

Backend áp dụng JWT authentication, role guard, principal-type guard, permission guard, validation pipe, Helmet, CORS và rate limiting. Người dùng ứng dụng và nhân viên nội bộ có luồng xác thực riêng. Admin Portal dùng staff access/refresh token; quyền staff được nạp từ chính sách role trong MongoDB khi xác thực. Hai role staff hiện có là `ADMIN` và `EMPLOYEE`; quyền mặc định vẫn có cho role chưa lưu chính sách. Cập nhật ma trận quyền chỉ qua endpoint staff có bảo vệ và được audit. UI không thay thế kiểm tra quyền ở Backend.

Phản hồi thành công được bọc dạng `{ "success": true, "data": ..., "timestamp": ... }`. Lỗi qua exception filter có dạng `{ "success": false, "error": { "code": ..., "message": ..., "statusCode": ... }, "timestamp": ..., "path": ... }`; `code` được dùng để phân loại lỗi, còn HTTP status vẫn là trạng thái phản hồi.

## Luồng nghiệp vụ

Các bước dưới đây mô tả boundary trong source; mỗi luồng còn phụ thuộc trạng thái provider và cấu hình môi trường.

### Nộp hồ sơ vay và ghi bằng chứng

```mermaid
sequenceDiagram
    actor Borrower as Người vay
    participant App as Mobile
    participant API as Backend
    participant DB as MongoDB
    participant Risk as Dịch vụ chấm điểm
    participant GW as Fabric Gateway
    participant Ledger as Fabric

    Borrower->>App: Hoàn thiện và gửi hồ sơ
    App->>API: Gửi yêu cầu đã xác thực
    API->>DB: Lưu hồ sơ SUBMITTED và audit
    Note over API,Risk: Workflow chấm điểm chạy nền; gọi service tùy provider và cấu hình
    API-)Risk: Gọi dịch vụ chấm điểm HTTP khi provider yêu cầu
    API->>GW: POST LOAN_APPLICATION_SUBMITTED nếu bật
    GW->>Ledger: Gửi transaction và đợi commit
    Ledger-->>GW: Transaction ID và bằng chứng
    GW-->>API: Kết quả sau commit
    API->>GW: Đọc lại bằng chứng đã ghi
    GW-->>API: Trả bản ghi để đối chiếu
    API->>DB: Lưu trạng thái và transaction mapping
    API-->>App: Trả hồ sơ đã nộp
```

Blockchain proof hiện được gọi cho mốc nộp hồ sơ đã ký. Mã sự kiện là `LOAN_SUBMITTED:<loanId>`. Backend kiểm tra bằng chứng hiện có trước, dùng transaction idempotent, đọc lại sau khi ghi và đối chiếu các trường chuẩn cùng hash hồ sơ. Nếu request ghi lỗi hoặc mất phản hồi, backend truy vấn bằng chứng thêm một lần để xử lý trường hợp Fabric đã commit; lỗi xác thực Gateway và lỗi toàn vẹn bằng chứng được trả ra để xử lý riêng. Thẩm định, phê duyệt, gọi vốn, giải ngân và trả nợ vẫn có logic nghiệp vụ riêng ở Backend/Fineract; không suy ra rằng toàn bộ vòng đời này đã ghi lên Fabric.

### Tóm tắt các luồng khác

1. **Đăng ký và đăng nhập:** Mobile gọi Backend để tạo tài khoản, xác thực và làm mới phiên theo luồng người dùng cuối.
2. **eKYC:** Mobile gửi thông tin/ảnh qua Backend; Backend quản lý phiên eKYC và gọi service Flask. Kết quả phụ thuộc service, model và dữ liệu gửi lên.
3. **Tạo, ký và nộp hồ sơ:** Backend lưu bản nháp, tính preview, chốt snapshot điều khoản và yêu cầu hợp đồng đã ký trước khi nộp.
4. **Thẩm định và phê duyệt:** Backend lưu trạng thái và đánh giá rủi ro qua provider đã chọn; quyết định vận hành do quy trình staff xử lý.
5. **Góp vốn:** Backend kiểm tra nghiệp vụ và gọi provider Fineract đang cấu hình; adapter phát triển không phải bằng chứng giao dịch Core Banking thật.
6. **Giải ngân:** Backend phối hợp quyết định staff, trạng thái khoản vay và provider Fineract. Cần cấu hình tài khoản/charge tương ứng ở môi trường Fineract.
7. **Theo dõi và trả nợ:** Mobile đọc lịch và trạng thái qua Backend; Backend điều phối thanh toán, cập nhật dữ liệu và đối soát theo provider.
8. **Tất toán:** Các module Backend quản lý yêu cầu, consent, settlement và audit; đây không phải một thao tác on-chain tự động.

Trong các luồng ký kết, người vay hiện có thể ký bằng chữ ký viết tay. VNPT SmartCA có phần đọc chứng thư nhưng giao dịch ký hoàn chỉnh còn bị chặn vì chưa xác nhận định dạng/kiểm chứng chữ ký PDF.

Tài liệu theo giai đoạn nằm trong [loan lifecycle](docs/loan-lifecycle/00-overview.md) và các [luồng nghiệp vụ](docs/flows/01-loan-application-and-contract-flow.md).

## Blockchain

`blockchain/` chứa Hyperledger Fabric 2.5.14, chaincode `p2p-loan`, Node.js REST Gateway và Compose network cho hai tổ chức peer `PlatformOrgMSP`, `AuditorOrgMSP`, Orderer và CouchDB trên channel `p2pchannel`. Chính sách endorsement của chaincode yêu cầu cả peer Platform và Auditor. Fabric được dùng làm ledger có kiểm soát danh tính để lưu bằng chứng giao dịch và lịch sử; dữ liệu nghiệp vụ gốc vẫn ở hệ thống off-chain. Chaincode có transaction tương thích cũ, Rule Engine và Penalty Engine. Fabric chỉ nên nhận mã tham chiếu giả danh và hash; không gửi CCCD, ảnh eKYC, email, số điện thoại hoặc tài liệu gốc lên ledger.

Backend có adapter tới REST Gateway. Khi bật `BLOCKCHAIN_ENABLED=true`, cần URL và bearer token Platform hợp lệ. Gateway hiện bind `127.0.0.1`; mọi route trừ `GET /health` yêu cầu bearer token tối thiểu 32 ký tự. Gateway dùng identity Platform; instance Auditor dùng identity/token riêng cho route quản trị. Token truyền qua header, không đặt trong URL/log; không mở Gateway trực tiếp ra Internet. Gateway chờ commit khi ghi và trả transaction ID/block number. Đọc chi tiết tại [Gateway README](blockchain/gateway/README.md), [network README](blockchain/network/README.md) và [chaincode README](blockchain/chaincode/p2p-loan/README.md).

Source hiện tích hợp Backend cho bằng chứng `LOAN_APPLICATION_SUBMITTED`. Các transaction khác tồn tại trong chaincode/Gateway nhưng không đồng nghĩa chúng đã được Backend gọi trong luồng tương ứng. Unit test và script network có trong repository; trạng thái container/network và kết quả E2E trên máy hiện tại chưa được xác nhận bởi lần viết tài liệu này.

## Kiểm thử

Chạy lệnh từ thư mục của thành phần tương ứng sau khi cài dependency và thiết lập các điều kiện của test:

| Thành phần | Lệnh có trong manifest/source | Phạm vi |
| --- | --- | --- |
| Backend | `npm test -- --runInBand` | Jest unit/service/controller tests |
| Backend | `npm run test:e2e -- --runInBand` | Jest E2E theo `test/jest-e2e.json`; có thể cần MongoDB |
| Backend | `npm run test:analytics` | Test riêng cho staff analytics |
| Admin Portal | `npm run test:workspace` | Workspace/navigation tests |
| Admin Portal | `npm run test:analytics` | Analytics/frontend model tests |
| Admin Portal | `npm run test:staff-rbac-baseline` | Role catalog tests |
| Admin Portal | `npm run lint` | ESLint |
| Mobile | `npm test` | Các test Node trong `scripts/*.test.mjs` |
| Mobile | `npm run lint` | Expo ESLint |
| eKYC | Chưa có lệnh test tái lập được theo cấu hình hiện tại | `model_test.py` là script kiểm tra model thủ công, không phải test suite portable; target `test` trong Makefile còn gọi Compose service `web`, trong khi service hiện tại là `py-ekyc-service` |
| Loan Risk API | `python -m unittest discover -s tests` | Unit tests dùng thư viện `unittest` |
| SmartCA API | Import các Postman collections trong `api_smartCA/` | Request thủ công; không phải kết quả kiểm thử tự động hoặc xác minh provider |
| Fineract source | `\.\gradlew.bat test -x :twofactor-tests:test -x :oauth2-tests:test -x :integration-tests:test` trong `fineract/fineract-dev/` | Gradle tests theo hướng dẫn của module; có thể mất thời gian và cần dependency môi trường |
| Fabric Gateway | `npm test` trong `blockchain/gateway/` | Node test runner |
| Chaincode | `npm test` trong `blockchain/chaincode/p2p-loan/` | Chaincode unit tests |

Các lệnh trên được đối chiếu với package scripts và tài liệu thành phần; chúng không phải kết quả test được chạy trong phiên cập nhật README này. Riêng eKYC chưa có test suite portable theo cấu hình hiện tại; target Makefile cũng chưa khớp service Compose. Test tích hợp có thể yêu cầu MongoDB replica set, model artifact hoặc service local.

## Triển khai và vận hành

- `backend/docker-compose.yml` chạy MongoDB replica set và MinIO; Backend NestJS chạy riêng bằng npm trong hướng dẫn phát triển.
- `ekyc_service/docker-compose.yml` chạy service eKYC và mount thư mục model weights.
- Fabric có network Compose, script khởi tạo channel và lifecycle chaincode. Đọc script trước khi chạy vì thao tác đó tạo hoặc thay đổi trạng thái network/ledger.
- Fineract đi kèm nhiều cấu hình Compose và có cơ sở dữ liệu riêng. Chọn cấu hình theo tài liệu Fineract, không mặc định chạy tất cả Compose cùng lúc.
- Credit scoring service cần model artifact tương ứng trước khi readiness đạt.

Backend có Swagger và health module; service Python có health/readiness endpoints. Các lệnh production, TLS topology, secret delivery, backup/restore và khả năng scale cần được thiết kế cho môi trường đích. Cấu hình local không phải cấu hình production.

## Trạng thái và giới hạn

| Module | Trạng thái theo source | Giới hạn cần biết |
| --- | --- | --- |
| Backend API | **Đã triển khai** | Nhiều provider phụ thuộc cấu hình; test không đồng nghĩa provider đang chạy |
| Mobile | **Đã triển khai** | Cần URL API và native runtime phù hợp với tính năng |
| Admin Portal | **Đã triển khai** | Thao tác được giới hạn bởi backend roles/permissions |
| eKYC | **Đã tích hợp** | Service cần model weights; runtime chưa được xác minh tại đây |
| Loan Risk API | **Đã tích hợp** | Artifact bị loại khỏi Git; `/ready` chưa có nghĩa nếu artifact thiếu |
| Fineract | **Một phần / cấu hình theo môi trường** | Adapter HTTP tồn tại; tenant, accounts, charges và service live cần cấu hình riêng |
| SmartCA VNPT | **Một phần / bị chặn ở bước hoàn tất chữ ký** | Kiểm tra chứng thư có triển khai; ký hoàn chỉnh chờ xác nhận định dạng và xác minh PDF |
| Fabric chaincode/Gateway | **Đã triển khai** | Backend chỉ tích hợp bằng chứng nộp hồ sơ; E2E runtime chưa xác minh trong lần cập nhật này |
| E2E toàn hệ thống | **Chưa xác minh** | Cần môi trường, credentials, model artifacts và các provider tương ứng |

Trong README này, **Implemented / Đã triển khai** nghĩa là có mã nguồn; **Integrated / Đã tích hợp** nghĩa là có kết nối giữa các thành phần trong source; **Verified / Đã xác minh** chỉ dùng khi có kết quả test hoặc runtime cụ thể; **Partial / Một phần** nghĩa là còn bước bị chặn hoặc phụ thuộc cấu hình; **Planned / Kế hoạch** chỉ dùng khi source/tài liệu có roadmap. Bảng dưới không đánh dấu kiểm thử E2E là đã xác minh; các test có trong source được liệt kê riêng và không phải kết quả chạy test của lần cập nhật README này. Các trạng thái này không xác nhận hiệu năng, bảo mật độc lập hoặc mức sẵn sàng production.

## Tài liệu tham khảo

- [Backend](backend/README.md)
- [Mobile](mobile/README.md)
- [Admin Portal](admin-portal/README.md)
- [eKYC Service](ekyc_service/README.md)
- [Loan Risk API](credit_scoring_api/README.md)
- [Blockchain và Fabric](blockchain/README.md)
- [Fineract loan products](docs/fineract-loan-products.md)
- [Fineract bootstrap](docs/fineract-bootstrap.md)
- [Luồng hồ sơ vay và hợp đồng](docs/flows/01-loan-application-and-contract-flow.md)
- [Luồng góp vốn](docs/flows/02-investment-and-funding-flow.md)
- [Luồng giải ngân](docs/flows/03-disbursement-flow.md)
- [Luồng trả nợ và chi trả nhà đầu tư](docs/flows/04-repayment-and-investor-return-flow.md)
- [Vòng đời khoản vay](docs/loan-lifecycle/00-overview.md)
- [Tài liệu Apache Fineract](https://fineract.apache.org/)
- [Tài liệu Hyperledger Fabric](https://hyperledger-fabric.readthedocs.io/)
