# P2P Lending Backend

NestJS 11 and Prisma backend for P2P registration, session management, and eKYC orchestration.

## Local development

1. Copy `.env.example` to `.env` and keep the development adapters selected.
2. Start PostgreSQL with `docker compose up -d postgres postgres_test`. The application database binds to `localhost:5434` to avoid overwriting an existing local PostgreSQL instance; tests use `localhost:5433`.
3. Run `npx prisma migrate deploy`, `npx prisma generate`, then `npm run start:dev`.
4. Open Swagger at `http://localhost:3000/api/docs`.

`docs/p2p-auth-ekyc.http` contains an HTTP Client collection for the phone registration and eKYC sequence.

## Integration modes

`IDENTITY_PROVIDER=development`, `FINERACT_PROVIDER=development`, and `EKYC_PROVIDER=mock` are local-only adapters. They persist application state and are idempotent, but they do not verify a real Keycloak, Apache Fineract, or eKYC deployment.

Production must supply credentials through environment variables and use an approved Keycloak PKCE mobile client. No real credential belongs in this repository.
