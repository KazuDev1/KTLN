# Local overdue scenario fixtures

Run from `backend` after `npm run build`:

```powershell
$env:OVERDUE_TEST_AS_OF = '2026-10-04'
npm run seed:overdue-scenarios
```

Stop the local backend on port 3000 first. The script rejects a running server
because its background servicing jobs use the live date. A process lock prevents
concurrent seed runs. Only the known localhost `p2p_lending` database, a real
localhost Fineract and a development identity provider are accepted.

## Fixture terms and actors

Twenty stable loan IDs/references `OVD-TC-01` through `OVD-TC-20` use the existing
`borrower@p2p.local` account (phone `0900000001`) and the existing
`investor@p2p.local` account (phone `0900000002`). Phone numbers are stored in
E.164 form and checked against those local numbers before any cleanup or seed
mutation. All loans use the borrower's existing Fineract client and savings
account; every investment uses the investor's existing account. The mobile loan
list displays each `purpose` as `OVD-TC-NN — scenario title`; `referenceCode`
remains `OVD-TC-NN`.

Before cleanup or funding, the script checks that the canonical borrower's
Fineract activation date is no later than the earliest fixture disbursement.
Fineract rejects historical loan submissions before client activation, so a
recently activated canonical client stops the run without changing seed data.

The seed uses a controlled fixture-only creation path because production
capacity/concurrency rules are not intended to permit twenty simultaneous
applications. It does not call or change the production capacity reservation
policy. After materializing the real Fineract-backed loans, the script reads
capacity from the production service and asserts its outstanding exposure equals
the independently summed live Fineract principal; repaid historical loans must
not count as exposure.

The prior draft created 20 borrower actors and one investor actor. Rerun cleanup
reverses only their OVD-TC-linked cash movements, empties and closes their
namespace-owned Fineract savings accounts, closes their Fineract clients, and
removes their Mongo users/profile/mapping records after verifying no foreign
loan or investment references remain. Fineract retains closed audit records for
activated clients and savings accounts; it does not permit hard-deleting those
after they have been used by loans and transfers.

The canonical investor has 100,000,000 VND at the current local setup. The seed
checks the full 240,000,000 VND gross funding requirement and deposits only the
shortfall into that local test savings account. Opening balance, top-up, gross
funding, repayments returned and final balance are recorded in recovery state.

Fineract's existing loan API rejects per-loan `daysInMonthType`. Therefore the
script creates/reuses the **isolated** `OVD-TC Actual 365` product, with equal
principal, daily interest, actual days / 365, 18% annual interest and the existing
`mifos-standard-strategy`. Existing products are preserved. The authoritative
schedule has twelve monthly installments of 1,000,000 VND principal.

Each fixture has an explicit isolated overdue-policy snapshot: 27% principal
interest, 10% late interest and zero grace days. Global settings remain unchanged.
Production tiers, principal-base choice and default-stop switches are retained
in that snapshot, so actual business mismatches remain observable. The manifest
stores the actual snapshot. Local recovery state also records the global policy.

Contract PDFs are rendered with the project's renderer and uploaded to MinIO
under `OVD-TC/`. They are **unsigned test contracts**, with PENDING status; the
script does not fabricate borrower/investor signatures or acceptance records.

Loan disbursement, installment and repayment dates derive from the configurable
anchor; default `2026-10-04`. Wallet setup and real funding/repayment settlement
transfers run at the anchor date, because the existing custody account predates
neither the historical loan schedules nor their repayments. Provider loan
repayments retain their actual historical scenario dates. This is an explicit
historical fixture convention, not evidence of historical wallet settlement.

## Verification

Expected charges are computed independently from actual provider schedules,
separately for every installment, using actual UTC days / 365. There is no default
freeze in the benchmark. For partial payments, earned charges before payment and
subsequent charges on the remaining base are checked separately. Principal-first
post-payment balances are also checked against observed provider balances.

VND rounding: floor the combined raw charge per installment, floor its principal
component, and assign the residual VND to late interest. Normal provider interest
is checked against nearest-VND ACT/365 calculations. Charge comparisons allow
one VND per installment; aggregate obligation comparisons allow at most twelve
VND, explicitly from those twelve independent rounding operations. Allocation,
principal and dates use exact comparisons; annual rate comparisons allow only
floating-point precision error.

TC13 makes a real one-VND provider allocation probe and reverses it before the
full payment; this detects allocation order that a fully paid transaction alone
cannot prove. No wallet transfer is fabricated for that reversed probe.

TC11/12 remain BLOCKED when repayment extension approval/rejection workflows
are absent. Funding deadline extension is not substituted for loan restructuring.
TC19 remains UNVERIFIED when daily accrual per principal is not exposed. A
calendar interval comparison alone cannot prove absence of double counting.
TC20 reads actual production notifications, without inserting synthetic records.

If VND is absent from Fineract's selected currencies, the charge-list API can
return an empty array even though VND charges are booked. This is reported as a
separate integration failure. The verifier then uses the **real provider schedule
and summary** for booked/paid/outstanding charges, compared with local ledger
aggregates by installment. It does not use local amounts as provider evidence.
Individual charge-ID visibility remains unverified. Paid charge reconciliation
failures still fail the relevant testcases. No currency configuration is changed.

## Reruns and cleanup

Before recreating fixtures, the script verifies ownership of stable Mongo IDs,
the two canonical emails/phones and Fineract external IDs. It reverses real repayments,
removes owned loan charges, undoes disbursement/approval and deletes provider
loans using APIs. Real savings movements are compensated in descending provider
transaction order. Each seed generation has distinct provider transfer references.
Only dependency documents linked to these loan IDs are deleted. Original and
compensating savings transactions stay in provider audit history; they are not
duplicate live financial movements.

**Narrow SQL fallback:** this local Fineract version's DELETE loan API can fail
because `m_loan_arrears_aging` retains a foreign-key reference. Following the
existing `reset-local-test-data.cjs` convention, the script backs up the matching
row in local recovery state, deletes only that row using a join on the verified
numeric loan ID AND `OVD-TC-NN` external ID, then retries the API. Foreign-key
checks stay enabled. No provider configuration or foreign loan is changed.

The recovery state handles interrupted runs and the initial draft's reused
provider references. It is local and gitignored. The manifest is overwritten,
not appended. Completed-run counts, duplicate checks and protection checks are
stored in `scripts/.overdue-scenario-state.json`. The script checks live provider
evidence for every local financial movement, and compares all non-fixture Mongo
documents, existing provider products and canonical actor balances before/after.

`overdue-test-scenarios.json` contains expected and actual numbers, IDs, schedules,
transactions, ledgers, allocation probes, notifications and assertion results.
An execution can finish successfully while business testcase results are FAIL,
BLOCKED or UNVERIFIED. No production business logic is changed by this script.
