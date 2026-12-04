# Blockchain – P2P Lending

Thư mục này chứa Hyperledger Fabric 2.5.14 cho hệ thống P2P Lending. Fabric
được dùng làm sổ cái dùng chung và audit trail cho các dữ liệu đã được các bên
đồng thuận. Chỉ lưu mã tham chiếu giả danh và hash; không lưu CCCD, họ tên, số
điện thoại, ảnh eKYC, tài liệu gốc hoặc thông tin nhạy cảm khác on-chain.

## Cấu trúc thư mục

| Thư mục / tệp | Mục đích |
| --- | --- |
| `chaincode/p2p-loan/` | Smart contract Node.js chạy trên Fabric. Đây là nơi định nghĩa dữ liệu on-chain, validation, rule và penalty. |
| `chaincode/p2p-loan/lib/` | Mã nghiệp vụ chaincode: contract boundary, repository đọc/ghi ledger, Rule Engine, Penalty Engine, validator và utility Fabric. |
| `chaincode/p2p-loan/lib/penalty/` | Penalty Engine: policy, tính penalty deterministic, áp dụng effects lên loan/borrower, immutable penalty record và penalty history. |
| `chaincode/p2p-loan/test/` | Unit test cho chaincode, bao gồm tương thích API cũ, Rule Engine và Penalty Engine. |
| `gateway/` | Node.js Fabric Gateway. Có CLI cho các thao tác cũ và REST server cho các API nghiệp vụ mới. |
| `gateway/src/` | Cấu hình TLS/identity, client Gateway và REST endpoint. |
| `network/` | Cấu hình mạng Fabric local: Docker Compose, channel, lifecycle chaincode, external builder và các script vận hành. |
| `network/compose/` | Docker Compose cho Orderer, hai peer, hai CouchDB và dịch vụ chaincode CCaaS. |
| `network/scripts/` | Script tạo crypto material, khởi động mạng, tạo/join channel, deploy/upgrade chaincode và kiểm tra mạng. |
| `network/organizations/` | Chứng chỉ và MSP phát sinh cho Orderer, `PlatformOrgMSP` và `AuditorOrgMSP`. Thư mục này được `cryptogen` tạo khi start network và bị Git ignore vì chứa private key. |
| `docs/` | Tài liệu kiến trúc, kiến thức Fabric và [Rule/Penalty Engine](docs/26-Rule-Penalty-Engine.md). |
| `scripts/` | Lệnh rút gọn để start/stop mạng từ thư mục `blockchain`. |
| `wallets/` | Vị trí dành cho wallet/identity cục bộ nếu cần; không dùng để lưu secret production. |
| `.gitignore` | Loại trừ artifact, wallet và dữ liệu cục bộ không được commit. |

## Thành phần mạng

```text
PlatformOrgMSP peer  ─┐
                     ├─ p2pchannel ─ OrdererOrg
AuditorOrgMSP peer   ─┘

Mỗi peer dùng CouchDB làm world state.
Chaincode: p2p-loan (CCaaS), endorsement: PlatformOrgMSP AND AuditorOrgMSP.
```

- `PlatformOrgMSP`: thực hiện các thao tác của borrower/lender như tạo khoản
  vay, chuyển tiền tham chiếu và trả nợ.
- `AuditorOrgMSP`: quản trị rule, đăng ký trạng thái borrower giả danh, duyệt/
  từ chối khoản vay, audit và áp dụng penalty.
- Mọi giao dịch ghi phải được hai peer endorse trước khi orderer đưa vào block.

## Chức năng đã có

### 1. Loan proof và API tương thích

Các transaction cũ vẫn được giữ để không làm hỏng client đã tích hợp:

- `CreateLoan`, `ReadLoan`, `LoanExists`, `GetAllLoans`
- `RecordLoanApplicationSubmitted` (idempotent evidence for the Mongo
  application submission boundary)
- `UpdateLoanStatus`, `RecordFunding`, `RecordDisbursement`,
  `RecordRepayment`, `SettleLoan`
- `GetLoanHistory`, `VerifyLoanHash`

Các bản ghi dùng hash/document reference; dữ liệu gốc vẫn thuộc backend,
MinIO hoặc hệ thống nghiệp vụ off-chain.

### 1.1. Nhật ký nghiệp vụ theo vai trò

`RecordWorkflowEvent` ghi timeline bất biến cho hồ sơ vay: tạo/nộp hồ sơ,
thêm/gỡ tài liệu, đổi trạng thái, ký hợp đồng, giải ngân và trả nợ. Timeline
đầu tư ghi nhà đầu tư xác nhận vốn/hợp đồng và phần thanh toán được phân bổ.
Mỗi sự kiện gắn vai trò người thực hiện; mã người dùng được băm, còn dữ liệu
được giới hạn theo loại sự kiện. Tên, CCCD và file gốc không được gửi lên chain.
Các sự kiện chỉ phát sinh cho thao tác thực hiện sau khi bật tích hợp; dữ liệu
cũ không được tự tạo lịch sử ngược.

### 2. Rule Engine

Luồng V2 dùng cấu hình do Auditor quản trị, không hard-code hạn mức hay mức
phạt trong chaincode.

- `PutRuleConfig`, `GetRules`: lưu và đọc cấu hình rule đang hoạt động.
- `RegisterBorrower`, `GetBorrower`: lưu trạng thái KYC, blacklist, freeze và
  credit score bằng mã tham chiếu giả danh.
- `CreateLoanV2`: kiểm tra KYC, blacklist/freeze, hạn mức, lãi suất, ngày đáo
  hạn, borrower/lender khác nhau và khoản vay default trước khi ghi ledger.
- `ApproveLoan`, `RejectLoan`: chỉ Auditor được thực hiện và yêu cầu khoản vay
  ở trạng thái `PENDING`.
- `Transfer`, `RepayLoan`: kiểm tra số tiền dương, trạng thái khoản vay, quyền
  borrower và không cho trả vượt số dư gốc.
- `AuditTransaction`: ghi audit record bất biến với evidence hash.

Rule được chạy trong proposal simulation trước endorsement. Nếu bất kỳ rule
nào thất bại thì transaction không tạo block và không ghi world state.

### 3. Penalty Engine

- `PutPenaltyPolicy`, `DisablePenaltyPolicy`: Auditor tạo/vô hiệu hóa policy.
- `CalculatePenalty`: tính trước số tiền phạt theo policy.
- `ApplyPenalty`: chỉ Auditor được áp dụng penalty; tạo record bất biến và cập
  nhật ảnh hưởng hiện tại lên borrower/khoản vay.
- `GetPenalties`, `GetLoanPenalties`, `GetBorrowerPenalties`,
  `GetPenaltyHistory`: truy vấn penalty và lịch sử.

Policy có thể cấu hình fixed amount, basis-point rate, số tiền phạt tối đa,
giảm credit score, blacklist, khóa vay, đánh dấu default và điều kiện quá hạn.
Thời điểm quá hạn dùng Fabric transaction timestamp để bảo đảm deterministic.

### 4. Event và auditability

- `RuleValidated`: phát khi một operation V2 vượt qua Rule Engine.
- `PenaltyApplied`: phát khi áp dụng penalty; payload có các domain event như
  `PenaltyRecorded`, `LatePayment` hoặc `LoanDefault` khi phù hợp.
- Penalty, transfer, repayment và audit record đều có transaction ID. Block
  number được REST Gateway trả về sau commit vì chaincode không thể biết block
  number trước khi orderer tạo block.

### 5. REST Gateway

Gateway REST là lớp transport trên Fabric Gateway, không phải API NestJS.
Nó chờ transaction commit rồi trả về `transactionId`, `blockNumber` và kết
quả transaction.

| Nhóm API | Endpoint |
| --- | --- |
| Health | `GET /health` |
| Borrower | `POST /api/v1/borrower` |
| Rule | `POST`, `GET /api/v1/rules` |
| Penalty policy | `POST /api/v1/penalty-policies`, `POST /api/v1/penalty-policies/disable` |
| Loan | `POST /api/v1/loan`, `/loan/approve`, `/loan/reject`, `/loan/repay` |
| Transfer và audit | `POST /api/v1/transfer`, `POST /api/v1/audit` |
| Penalty | `POST /api/v1/penalties/apply`, `GET /api/v1/penalties` và các endpoint truy vấn theo loan/borrower/history |

Chạy hai instance tách biệt theo identity và bearer token riêng. Mỗi API ngoài
`GET /health` cần header `Authorization: Bearer <token>`; Backend chỉ giữ token
của instance Platform. Token phải dài tối thiểu 32 ký tự, lấy từ secret manager
hoặc biến môi trường, không ghi vào Git:

```bash
# Thao tác Platform
cd gateway
GATEWAY_AUTH_TOKEN="$PLATFORM_GATEWAY_TOKEN" FABRIC_GATEWAY_ORG=PlatformOrgMSP PORT=8088 npm run serve

# Quản trị và penalty của Auditor
GATEWAY_AUTH_TOKEN="$AUDITOR_GATEWAY_TOKEN" FABRIC_GATEWAY_ORG=AuditorOrgMSP PORT=8089 npm run serve
```

REST Gateway bind `127.0.0.1`; thiếu token cấu hình sẽ fail-closed và request
thiếu/sai token nhận `401`. Route ghi tiếp tục bị giới hạn theo identity của
từng instance. Backend dùng `BLOCKCHAIN_GATEWAY_AUTH_TOKEN` có cùng giá trị với
token Platform; token Auditor phải riêng. Gateway và Backend hiện kết nối qua
loopback HTTP trên cùng host. Nếu đưa chúng qua host/network boundary, cần TLS
và mạng riêng được bảo vệ.

Cấu hình local Compose publish peer, orderer và CouchDB trên `127.0.0.1`; các
container vẫn giao tiếp qua Docker network nội bộ. Compose yêu cầu
`P2P_COUCHDB_PASSWORD` từ environment hoặc file `.env` trong thư mục
`network/compose`; chuẩn bị local config bằng lệnh sau rồi thay placeholder
trong file local:

```bash
cp network/compose/.env.example network/compose/.env
```

Khi dùng volume cũ, cấu hình phải khớp password đã thiết lập cho CouchDB của
volume đó.
Production topology và cách cấp secret production chưa được xác minh.

Chaincode kiểm tra MSP tại contract boundary: các thao tác Platform hiện được
consumer xác nhận (`CreateLoan`, `CreateLoanV2`, `RecordLoanApplicationSubmitted`,
`Transfer`, `RepayLoan`) chỉ nhận `PlatformOrgMSP`; governance, approval, audit
và penalty giữ quyền `AuditorOrgMSP`. Các hàm lifecycle cũ
(`UpdateLoanStatus`, `RecordFunding`, `RecordDisbursement`, `RecordRepayment`,
`SettleLoan`) cho phép cả hai MSP cấu hình. CLI legacy hiện gọi
`UpdateLoanStatus` bằng identity Platform để đặt trạng thái `APPROVED`, nên
Platform vẫn có thể bỏ qua transaction `ApproveLoan` chỉ dành cho Auditor khi
gọi trực tiếp Fabric. REST Gateway không expose `UpdateLoanStatus`. Thu hẹp
quyền theo từng transition sẽ đổi hành vi CLI legacy và cần quyết định chính
sách riêng. MSP khác bị từ chối ở các hàm lifecycle này; các hàm đọc hiện giữ
nguyên hành vi.

## Chạy và kiểm tra local

Yêu cầu: Docker Desktop đang chạy, Docker Compose và Git Bash trên Windows.

```bash
cd blockchain

# Khởi động network, tạo channel, deploy chaincode và kiểm tra lifecycle
./scripts/start.sh

# Unit test chaincode
cd chaincode/p2p-loan
npm test
```

Lần chạy lại với cùng `CC_VERSION` và `CC_SEQUENCE` sẽ bỏ qua lifecycle đã
commit. Khi nâng cấp chaincode, tăng cả version và sequence:

```bash
cd blockchain
CC_VERSION=1.2 CC_SEQUENCE=2 bash network/scripts/deploy-chaincode.sh
```

Dừng container nhưng giữ ledger volume:

```bash
cd blockchain
./scripts/stop.sh
```

## Trạng thái kiểm chứng

- Unit test chaincode: 8/8 test pass.
- Network local: chaincode CCaaS đã package, install, approve và commit với
  endorsement của cả PlatformOrgMSP và AuditorOrgMSP.
- Backend/gateway host phải chạy khi Docker Desktop đang hoạt động; nếu peer
  port `7051` không mở, kiểm tra Docker Desktop trước khi gọi Gateway.

Xem chi tiết data model, rule, penalty và lifecycle tại
[docs/26-Rule-Penalty-Engine.md](docs/26-Rule-Penalty-Engine.md).
