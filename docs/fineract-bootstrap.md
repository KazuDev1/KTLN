# Fineract Product Bootstrap

## Purpose

Sets up the minimum Fineract financial products required by the P2P Lending system in a **development** environment.

After running this script, the Fineract tenant will have:

| Type | Product Name | ShortName | Purpose |
|---|---|---|---|
| **Savings** | P2P Wallet | P2PW | Transactional wallet for Borrowers & Investors |
| **Loan** | P2P Consumer Loan | P2PC | All consumer loan purposes (EDUCATION, MEDICAL, etc.) |

## Prerequisites

- Fineract is running (typically via `docker compose up` in `fineract/fineract-dev/`)
- Backend `.env` file has valid Fineract connection settings:

```env
FINERACT_BASE_URL=http://localhost:8081/fineract-provider/api/v1
FINERACT_TENANT_ID=default
FINERACT_USERNAME=mifos
FINERACT_PASSWORD=password
```

## How to Run

```bash
cd backend

# Standard run — creates products if missing, verifies if existing
npm run fineract:bootstrap

# Dry-run — shows what would be done without making changes
npm run fineract:bootstrap -- --dry-run

# Reconcile — updates existing products with drifted configuration
npm run fineract:bootstrap -- --reconcile
```

## Idempotency

The script is **idempotent** — running it multiple times produces the same result:

- Products are identified by `shortName` (not numeric ID)
- If a product already exists with the correct `shortName`, it is verified but not recreated
- If configuration has drifted, the script reports the drift
- Use `--reconcile` flag to explicitly update drifted products

```
First run:  [CREATED] Savings "P2P Wallet" (ID: 5)
            [CREATED] Loan "P2P Consumer Loan" (ID: 3)

Second run: [FOUND] Savings "P2P Wallet" (ID: 5) — config OK
            [FOUND] Loan "P2P Consumer Loan" (ID: 3) — config OK
```

## Environment Safety

- **Production environments are refused** — the script checks `NODE_ENV`
- Credentials are never logged to console
- No direct database writes — only Fineract REST APIs are used
- The script does NOT run at application startup

## Product vs Purpose

```
Loan Product (Fineract)     Purpose (P2P Backend)
═══════════════════════     ═══════════════════════
P2P Consumer Loan     ──→   EDUCATION
                      ──→   MEDICAL
                      ──→   SHOPPING
                      ──→   PERSONAL
                      ──→   OTHER
```

A single Loan Product defines the **financial template** (principal bounds, interest, term).
The **purpose** is metadata stored in the P2P Backend `Loan.purpose` field.

## Product Configuration (DEV)

### P2P Wallet (Savings)

| Field | Value |
|---|---|
| Currency | VND (0 decimals) |
| Annual Interest | 0% |
| Overdraft | Disabled |
| Accounting | NONE |

### P2P Consumer Loan

| Field | Value |
|---|---|
| Currency | VND (0 decimals) |
| Principal | 5,000,000 — 100,000,000 |
| Term | 3 — 36 months |
| Repayment | Monthly (every 1 month) |
| Interest | 1.0% — 3.0% per month (default 1.5%) |
| Interest Type | Flat |
| Amortization | Equal Installments |
| Accounting | NONE |

> **Note**: These are development values. Production financial parameters must be reviewed and approved by business.

## Inspecting Created Products

After bootstrap, inspect products via:

1. **Fineract Admin UI**: Navigate to Products → Loan Products / Savings Products
2. **API**: `GET /loanproducts` or `GET /savingsproducts` with proper auth headers
3. **Bootstrap output**: The script prints a summary with product IDs

## Source of Truth

- **Product template** (principal, interest, term bounds): Fineract
- **Loan purpose, status, borrower data**: P2P Backend MongoDB
- **Product IDs**: Looked up at runtime via API, never hardcoded

## Files

| File | Purpose |
|---|---|
| `scripts/fineract/bootstrap-products.ts` | Main orchestrator |
| `scripts/fineract/product-definitions.ts` | Product configurations |
| `scripts/fineract/fineract-api.ts` | HTTP helpers |
| `scripts/fineract/bootstrap-products.spec.ts` | Unit tests |
