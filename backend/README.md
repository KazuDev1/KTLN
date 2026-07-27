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
4. Run the idempotent development seed with `npm run seed`.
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

`docs/p2p-auth-ekyc.http` contains the phone registration and eKYC flow.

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

`IDENTITY_PROVIDER=development`, `FINERACT_PROVIDER=development`, and
`EKYC_PROVIDER=mock` are local-only adapters. Production must use approved
Keycloak, Fineract and eKYC credentials supplied through environment variables.
No real credential belongs in this repository.
