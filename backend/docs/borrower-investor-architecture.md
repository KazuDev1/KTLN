# Borrower–Investor Architecture

## 1. Architecture before

- Mobile exposed one registration form and always submitted both `BORROWER` and
  `LENDER`.
- `p2p_users` stored shared identity and integration state, but did not own a
  primary business role.
- There were no separate borrower/investor profile tables.
- Authentication and eKYC were centralized and already reusable.
- Finance screens mixed borrowing and investing actions on one dashboard.
- Business modules for loans, investments, contracts, payments and
  notifications were not represented in the NestJS application boundary.

## 2. Architecture after

Authentication and eKYC remain shared. Every new registration has one immutable
route-selected business role:

```text
                         AuthModule / eKYC
                               |
                  +------------+------------+
                  |                         |
           Borrower domain            Investor domain
                  |                         |
        AI credit -> Loan          Bank/risk -> Investment
                  |                         |
                  +------ Contract ---------+
                           Payment
                    Fineract / Blockchain
```

`LENDER` remains accepted only as a legacy alias for `INVESTOR`. Old requests
that submit `roles` still work, while new clients submit the singular `role`.
Privileged roles (`ADMIN`, `SUPPORT`, `AUDITOR`) can never be self-assigned
through registration.

## 3. Folder structure

```text
backend/src/modules/
├── auth/                 centralized login, refresh, logout and JWT validation
├── p2p-auth/             registration, P2P tokens and feature permissions
├── borrower/             borrower profile
├── investor/             investor profile
├── loan/                 applications, marketplace and reducing-balance schedule
├── investment/           investor funding and portfolio
├── contract/             loan/investment contract read model
├── payment/              repayments and payment history
├── notification/         user notifications
├── blockchain/           Hyperledger Fabric application boundary
├── fineract/             Apache Fineract application boundary
├── ai-credit/            borrower-only credit score boundary
└── ekyc/                 shared identity verification

mobile/src/app/(auth)/
├── register.tsx
└── register/
    ├── borrower.tsx
    └── investor.tsx
```

## 4. Database ERD changes

```text
P2pUser 1 ─── 0..1 BorrowerProfile
P2pUser 1 ─── 0..1 InvestorProfile
P2pUser 1 ─── * Loan (borrower)
P2pUser 1 ─── * Investment (investor)
Loan    1 ─── * Investment
Loan    1 ─── * Payment
Loan    1 ─── * Contract
Investment 1 ─ * Payment
Investment 1 ─ * Contract
P2pUser 1 ─── * Notification
```

Shared identity, authentication and integration columns remain in `p2p_users`.
Borrower-only data (`employment_status`, `monthly_income`, `credit_score`) is in
`borrower_profiles`. Investor-only data (`bank_account`, `risk_tolerance`,
`investment_tier`) is in `investor_profiles`.

The legacy administrative `users` table is intentionally unchanged. It belongs
to the existing back-office authentication domain and is not merged with P2P
customers during this progressive migration.

## 5. Frontend routing changes

| Route | Purpose | Submitted role |
| --- | --- | --- |
| `/register` | Registration type landing | none |
| `/register/borrower` | Borrower registration | `BORROWER` |
| `/register/investor` | Investor registration | `INVESTOR` |
| `/login` | Shared login | resolved from account |
| `/otp-verification` | Shared OTP | preserves route-selected role |
| `/home` | Role-aware dashboard | resolved from session |

Borrowers do not receive Marketplace or Portfolio tabs. Investors receive the
loan marketplace, portfolio and return-oriented dashboard. Authentication,
forgot-password, OTP and eKYC remain shared.

## 6. Backend modules and API changes

Existing APIs remain:

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- all existing `/api/v1/ekyc/*` endpoints

New APIs:

| Method | Route | Role |
| --- | --- | --- |
| GET/PATCH | `/api/v1/borrower/profile` | Borrower |
| POST/GET | `/api/v1/borrower/loans` | Borrower |
| GET | `/api/v1/borrower/loans/:id/repayment-schedule` | Borrower |
| GET | `/api/v1/borrower/credit/score` | Borrower |
| GET/PATCH | `/api/v1/investor/profile` | Investor |
| GET | `/api/v1/investor/loans` | Investor |
| POST/GET | `/api/v1/investor/investments` | Investor |
| GET | `/api/v1/contracts` | Authenticated user |
| GET | `/api/v1/payments` | Authenticated user |
| POST | `/api/v1/payments/repayments` | Borrower |
| GET/PATCH | `/api/v1/notifications`, `/:id/read` | Authenticated user |

Financial commands use both role guards and approved-eKYC guards.

## 7. JWT payload

P2P access tokens now include role, account status and granted command
permissions while retaining the legacy `roles` array:

```json
{
  "sub": "user-uuid",
  "phoneNumber": "+84...",
  "role": "BORROWER",
  "roles": ["BORROWER"],
  "status": "ACTIVE",
  "ekycStatus": "APPROVED",
  "permissions": [
    "BORROWER_PROFILE_READ",
    "BORROWER_PROFILE_UPDATE",
    "BORROWER_LOAN_CREATE",
    "PAYMENT_CREATE"
  ],
  "tokenType": "p2p_access"
}
```

Refresh-token rotation and server-side token hashes remain unchanged.

## 8. RBAC matrix

| Capability | Borrower | Investor | Staff/Admin | Auditor |
| --- | ---: | ---: | ---: | ---: |
| Shared authentication/eKYC | Yes | Yes | Existing policy | Existing policy |
| Borrower profile | Own | No | Future ops API | Read-only future |
| AI credit score | Own only | No | Future ops API | No |
| Create loan | Yes, approved eKYC | No | No | No |
| Browse fundable loans | No | Yes | Future ops API | Read-only future |
| Invest | No | Yes, approved eKYC | No | No |
| Repay loan | Yes, approved eKYC | No | No | No |
| Contracts/payments | Own | Own | Future ops API | Read-only future |

## 9. Interest calculation

Loan schedules use reducing balance (amortized declining balance), never flat
rate. For monthly rate `r`, principal `P` and term `n`:

```text
payment = P × r × (1 + r)^n / ((1 + r)^n - 1)
interest[m] = openingPrincipal[m] × r
principal[m] = payment - interest[m]
```

## 10. Migration steps

1. Back up PostgreSQL.
2. Deploy code that accepts both legacy `roles` and new singular `role`.
3. Run `npx prisma migrate deploy`.
4. Existing `LENDER` assignments are mirrored to `INVESTOR`.
5. Existing borrower/investor profiles are backfilled idempotently.
6. Import/update Keycloak realm roles with `INVESTOR` and `AUDITOR`.
7. Deploy the mobile build with route-selected registration.
8. Monitor legacy `roles` usage; remove it only in a future major API version.

User/profile writes are one PostgreSQL transaction and roll back together.
Keycloak and Fineract provisioning remains an explicit saga because a database
transaction cannot atomically include remote systems. `registration_jobs`
preserves retry and compensation state.

## 11. Compatibility and breaking changes

- No existing endpoint was removed.
- `roles` on registration is deprecated but accepted.
- `LENDER` is deprecated but accepted and interpreted as Investor.
- New registrations using `role` cannot create dual-role accounts.
- The mobile `UserRole` is now `borrower | investor`; persisted sessions are
  refreshed by the existing refresh-token flow.
- Applying the migration is required before starting the updated backend.

## 12. Integration boundaries and future extensions

- Implement the concrete Fabric Gateway adapter behind `BlockchainModule`; only
  persist committed transaction IDs and contract hashes.
- Extend `FineractModule` with loan-account, repayment-schedule, penalty,
  settlement, wallet-ledger and return commands.
- Connect `AiCreditModule` to the scoring service using an outbox/idempotency
  key; never expose its endpoints to Investor roles.
- Add bank-account provider webhooks and explicit verification states.
- Add an outbox table for reliable Blockchain/Fineract/notification delivery.
- Add staff/auditor read models without granting customer command permissions.
- Remove `LENDER` and the legacy `roles` request field only in API v2 after
  telemetry shows no remaining clients.
