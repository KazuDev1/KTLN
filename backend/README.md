# P2P Lending Backend

NestJS 11 and MongoDB backend for P2P registration, session management,
eKYC, loans, investments and repayment orchestration. Apache Fineract keeps
its own MariaDB/MySQL database and Hyperledger Fabric remains an independent
immutable ledger.

## Local MongoDB

MongoDB Compass is only a GUI. The backend needs a running MongoDB Server.
The included Compose file starts MongoDB 7 as a one-node replica set so
multi-document financial transactions work locally:

```powershell
docker compose up -d mongo mongo-init
docker compose ps
```

For a Windows MongoDB service installed outside Docker:

```powershell
sc.exe query MongoDB
net start MongoDB
```

Use this application connection string:

```text
mongodb://127.0.0.1:27017/p2p_lending
```

In MongoDB Compass, connect to `mongodb://127.0.0.1:27017`, then open the
`p2p_lending` database. Compass is never imported by the application.

## Run

1. Copy `.env.example` to the untracked `.env` file.
2. Start MongoDB with the Compose command above.
3. Run `npm install`.
4. Reset only application development data and create the three local P2P accounts:

   ```powershell
   npm run db:reset-dev
   npm run seed:dev-users
   ```

   Both commands refuse to run with `NODE_ENV=production`. The reset keeps
   system collections such as roles and permissions, and removes only the
   application collections listed by the script.
5. Run `npm run start:dev`.
6. Open Swagger at `http://localhost:3000/api/docs`.

Verification commands:

```powershell
npm run lint
npm run typecheck
npm run test
npm run test:e2e
npm run build
mongosh "mongodb://127.0.0.1:27017/p2p_lending"
```

## Rebuild the deterministic demo database

After the local/dev reset, rebuild the reusable demo cases with:

```powershell
npm run seed:demo
npm run seed:demo:verify
```

### Demo nhiều khách hàng và hợp đồng cuối

Bộ dữ liệu này dùng MongoDB riêng có tên kết thúc bằng `_demo`. Chạy từ thư mục gốc dự án trong PowerShell với cấu hình MongoDB và MinIO của môi trường development:

```powershell
$env:NODE_ENV = "development"
$env:MONGODB_DB_NAME = "p2p_lending_demo"
node scripts/seed-30-customers.cjs
npm --prefix backend run seed:demo-borrower-applications -- --apply
npm --prefix backend run seed:demo-investor-funding -- --apply
npm --prefix backend run seed:demo-final-agreements -- --dry-run
npm --prefix backend run seed:demo-final-agreements -- --apply
npm --prefix backend run seed:demo-repayment -- --apply
npm --prefix backend run seed:demo-reconciliation -- --apply
npm --prefix backend run seed:demo-payoff -- --apply
```

Khởi động backend với cùng tên database để mở dữ liệu trên Admin Portal. Bước hợp đồng cuối tạo PDF có danh sách nhà đầu tư và phần vốn của từng người. Ba lệnh tiếp theo tạo ca trả kỳ đầu đúng hạn, quá hạn, hoàn trả lỗi và tất toán mẫu. Chạy tuần tự trên database demo mới để ngày trên PDF và dữ liệu trả nợ khớp nhau. Có thể dừng sau lệnh trả nợ để xem khoản đang vay trước khi chạy tất toán. Các dòng thanh toán có nhãn Demo và không có bút toán Fineract hoặc biến động số dư ví.

Để demo giải ngân và trả nợ có số dư và lịch trả khớp Fineract, dùng bộ `seed:demo` và `seed:demo:verify` trên môi trường sandbox riêng đã chuẩn bị đúng hai tài khoản cơ sở. Không chạy bộ đó trên database 30 khách hàng.

The seed refuses production or non-local Mongo/Fineract endpoints, reuses the
two baseline users and their existing savings accounts, and cleans only records
marked with the `DEMO-*` `demoCase` metadata (the legacy `DEMO-*` loan numbers
are also cleaned once during migration). Each demo loan keeps a valid canonical
`loan_*` ID and `LN-*` public loan number so the normal detail endpoint accepts
it; the case label is stored separately in `demoCase`. Completed non-expired
demo transfers are reversed through `FinancialMovementService` with a run-scoped
provider reference; the funding-expired funding/refund pair keeps its
deterministic provider references so a rerun cannot refund it twice. Fineract
loans use deterministic external IDs derived from those canonical IDs and the
first rerun reuses the old `p2p-loan-loan_demo_*` records when present rather
than creating duplicates. Set `DEMO_REFERENCE_DATE=YYYY-MM-DD` to override the
reference date (the default is `2026-09-29`).

The script verifies the normalized first repayment date across Mongo, Fineract,
the backend repayment schedule and the mobile Home projection. If the current
Fineract instance rejects charge creation (`POST /charges` returns 403), the
overdue case remains `PROJECTED` and the script reports that provider limitation;
the rest of the demo still uses the real movement/settlement services.

## Loan auto-approval threshold

On the admin portal's **Hồ sơ vay** screen, an ADMIN with
`SYSTEM_CONFIG_MANAGE` can configure the probability-of-default threshold.
After a successful AI assessment, a loan is automatically approved only when
its probability of default is strictly below the configured value. The default
is 25%; the value is persisted in the `system_settings` collection under the
`loan-risk` section and each automatic decision is written to the audit log.

`docs/p2p-auth-ekyc.http` contains the phone registration and eKYC flow.

## Development accounts

`seed:dev-users` is idempotent and creates exactly these P2P accounts in the
local development database: Admin (`0900000001` / `admin`), Borrower
(`0900000002` / `TestClient123@`) and Investor (`0900000003` /
`TestClient123@`). Their email addresses and passwords are configured by the
`SEED_*` variables in `.env.example`; they are strictly local thesis
credentials and must never be reused in production.

## PostgreSQL data migration

PostgreSQL is not used by the NestJS runtime. The `pg` development dependency
exists only for the one-way migration tool. Set `POSTGRES_MIGRATION_URL` and
`MONGODB_URI`, then run:

```powershell
npm run migrate:postgres-to-mongo -- --dry-run --batch-size=500
npm run migrate:postgres-to-mongo -- --batch-size=500 --resume
npm run migrate:validate
```

To migrate or validate only one target, add `--collection=users`. The script
upserts by the existing public UUID, preserves timestamps, embeds authorization
relations, records `legacy_id_mappings`, reports progress and can be rerun.
Errors and source/target counts appear in the final JSON summary without
printing passwords, tokens or connection strings.

Before production cutover, keep the PostgreSQL backup read-only and run
`--validate-only`. Rollback consists of stopping the new backend, restoring the
previous release and pointing that previous release at the unchanged
PostgreSQL backup. Do not attempt a reverse write migration after MongoDB has
accepted production traffic.

## Integration modes

`IDENTITY_PROVIDER=development` and `FINERACT_PROVIDER=development` are
local-only adapters. eKYC uses the configured remote provider at runtime;
there is no endpoint that fabricates an approval result. Production must use
approved Keycloak, Fineract and eKYC credentials supplied through environment
variables. No real credential belongs in this repository.
