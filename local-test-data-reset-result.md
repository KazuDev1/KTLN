# LOCAL TEST DATA RESET RESULT

## SAFETY

Environment: `development` (explicit for reset/verify process).
Mongo: `127.0.0.1:27017/p2p_lending`, local Docker container `p2p-backend-mongo`.
Fineract: `127.0.0.1:8082`, tenant `default`, local Compose project `fineract-dev`.
Identity/Fineract providers: development adapters with local Fineract.

**PASS** — no staging, UAT, production, or shared endpoint was targeted.

## PRESERVED USERS

Borrower:
- Email / phone: `borrower@p2p.local` / `0900000001` (Mongo `+84900000001` normalized to canonical phone).
- Mongo ID: `usr_01m1v61gvt6bgy54a50n3hx7z4`.
- Fineract client / savings: `1` / `2`, both ACTIVE; one mapping each.
- Balance: **100,000,000 VND** (Fineract and API).
- Status/eKYC/PIN/Smart OTP: ACTIVE / APPROVED / CONFIGURED / ACTIVE.

Investor:
- Email / phone: `investor@p2p.local` / `0900000002` (Mongo `+84900000002` normalized to canonical phone).
- Mongo ID: `usr_01m1v61h0q8sc64zz3h69e145q`.
- Fineract client / savings: `3` / `3`, both ACTIVE; one mapping each.
- Balance: **100,000,000 VND** (Fineract and API).
- Status/eKYC/PIN/Smart OTP: ACTIVE / APPROVED / CONFIGURED / ACTIVE.
- Auto Invest: no investor configuration exists; endpoint returns `data: null`; active principal and reserved amount are 0.

End users after reset: borrower `1`, investor `1`, total `2`. Staff/system users and Fineract product/configuration accounts were retained.

## CLEANUP

| Data | Before → after |
|---|---:|
| Mongo loans | 20 → **0** |
| Fineract OVD-TC loans | 20 → **0** |
| Investments | 20 → **0** |
| Contracts | 20 → **0** |
| Payments | 108 → **0** |
| Loan-related financial movements | 148 → **0** |
| Overdue ledger | 65 → **0** |
| Notifications | 53 → **0** |
| Credit-score history | 51 → **0** |
| Investor exit requests | 0 → **0** |
| Investment transfers | 0 → **0** |
| Investor acceptances/funding reservations | 0 → **0** |
| Borrower exposure reservations | 0 → **0** (one exposure row retained, reservations empty) |
| Refund batches/items, platform-fee transactions | 0 → **0** |
| Loan contract MinIO objects | 20 → **0** (exact keys; binary backups retained locally) |
| Borrower/investor profiles | 1 / 1 → **1 / 1** |
| End-user users | 2 → **2** |

All 20 loan-linked audit-log references were removed; 25 unrelated/non-loan audit records remain. System settings hashes and Mongo indexes matched before/after.

Fineract reversed the old repayment transactions, deleted loan charges, undid disbursement/approval, then deleted the test loans. Its DELETE API rejected each loan because of the `m_loan_arrears_aging` foreign key. The cleanup used the permitted exact-row fallback only in local `fineract_default.m_loan_arrears_aging`, after rereading and recording each row immediately before deletion, then retried the provider DELETE. It did not issue broad table deletion or disable FK checks. The 20 exact row snapshots and loan/external IDs are in [local-test-data-reset-result.json](G:/Workspace/Study/HK1_2026_2027/KLTN/local-test-data-reset-result.json).

The borrower returned to 100M with no balance adjustment. The investor had been topped up by the OVD fixture to 240M; Fineract withdrawal transaction `9254` removed the 140M difference and converged to 100M. No Mongo balance was edited. Custody savings account `4` moved from 113,332 VND to 0 through reversal of the OVD-linked movements; the account itself was preserved and no direct balance reset was issued. Platform-revenue savings account `5` remains active at 0.

## BORROWER CAPACITY

Used exposure: **0 VND**.
Reserved exposure: **0 VND**.
Available: **200,000,000 VND**.
Concurrent loans: **0** (limit 5).
Credit score: **650 / EXCELLENT**, debt group 1, no prior default; API reports `canBorrow: true`.

## EARLY SETTLEMENT POLICY

Enabled: **YES**.
Version: **1** (effective source-code default; no Mongo override document exists).

- Remaining term >75%: **5%**
- Remaining term >50–75%: **3%**
- Remaining term >25–50%: **2%**
- Remaining term >0–25%: **1%**
- At/after maturity: **0%**
- Investor share / platform share: **100% / 0%**

Ready for new-loan snapshot: **YES**. Source stores the policy on the loan at application-contract generation/signature (`loan.service.ts`, including `earlySettlementPolicySnapshot`); there are no loans or snapshots after this reset.

## FINERACT

Borrower client/savings: **PASS**, client 1 and savings 2 ACTIVE.
Investor client/savings: **PASS**, client 3 and savings 3 ACTIVE.
Active/relevant old test loans: **0**.
Stale Mongo loan-to-provider references: **0** (Mongo loans collection is empty).
Custody/platform accounts and products/configuration: retained.

## LOGIN/API

Borrower: **PASS** — login, profile, savings, empty loan list, PIN configured, Smart OTP active.
Investor: **PASS** — login, profile, savings, empty investments list, PIN configured, Smart OTP active.
Capacity endpoint: **PASS** — eligible, used/reserved 0, available 200M.

## EARLY SETTLEMENT READY

**YES — reset preconditions are ready.** Borrower is eligible, savings are 100M, policy is enabled at 5%/3%/2%/1%, and the application-contract code snapshots the current policy. No loan was created, as requested. The real post-creation contract/sign/disbursement/payoff sequence remains for manual testing.

Diagnostic limitation: `GET /api/v1/borrower/loans/contracts` currently returns HTTP 400 `INVALID_LOAN_ID`. The Mobile contract flow uses loan-ID-specific application-contract routes; those routes were not exercised because creating a loan was explicitly out of scope. The diagnostic is recorded in the JSON result.

## INVESTOR EARLY EXIT READY

Backend: **YES** — investor exit request/listing/accept/cancel endpoints are present.
Full E2E with current two users: **NO — SECOND INVESTOR REQUIRED** (buyer must differ from seller and borrower). No Investor 2 was created.

## RESET IDEMPOTENCY

**PASS** — the second `apply` found zero business records. Borrower and investor both remained at 100,000,000 VND with delta 0; no new balance transaction was posted.

## FINAL VERDICT

**PARTIALLY READY** — borrower Early Settlement is ready for manual testing. Investor Early Exit backend is ready, while its full E2E test awaits `investor2@p2p.local`. The generic contract-list route diagnostic above remains visible.

## ARTIFACTS / VALIDATION

- Reset script: [reset-local-test-data.cjs](G:/Workspace/Study/HK1_2026_2027/KLTN/backend\scripts\reset-local-test-data.cjs)
- OVD cleanup-only provider/API path: [seed-overdue-test-scenarios.cjs](G:/Workspace/Study/HK1_2026_2027/KLTN/backend\scripts\seed-overdue-test-scenarios.cjs)
- Full exact counts, policy/API result, Fineract fallback row evidence, and idempotent rerun: [local-test-data-reset-result.json](G:/Workspace/Study/HK1_2026_2027/KLTN/local-test-data-reset-result.json)
- Backup directory: `G:/Workspace/Study/HK1_2026_2027/KLTN/backend\.local-reset-backups\2026-10-04T11-33-07-198Z`.
- `npm run build`: **PASS**. Reset and verify scripts: `node --check` **PASS**. Borrower/investor API verification: **PASS**.
- Backend is running locally with `npm run start:dev`.
- No commit or push.


