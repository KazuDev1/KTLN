# KLTN terminology and compatibility

This is the agreed project terminology. It is not a legal opinion or a claim that an internal threshold is prescribed by law.

| Vietnamese | Domain term / API concept |
|---|---|
| Cho vay / khoản vay | Loan |
| Khách hàng vay vốn | Borrower |
| Thời hạn cho vay / ngày đáo hạn | Loan term / maturity |
| Kỳ hạn trả nợ / lịch trả nợ | Installment / Repayment Schedule |
| Dư nợ gốc | outstandingPrincipal |
| Dư nợ gốc quá hạn | overduePrincipal |
| Lãi suất trong hạn | normalInterestRate / loan interest rate |
| Lãi trong hạn | normalInterest |
| Lãi đến hạn chưa thanh toán | unpaidDueInterest |
| Lãi trên dư nợ gốc quá hạn | overduePrincipalInterest |
| Lãi chậm trả trên tiền lãi | lateInterestOnUnpaidInterest |
| Phạt vi phạm khác | violationPenalty / Contract Violation Penalty |
| Trả nợ trước hạn / tất toán trước hạn | Early Settlement |
| Phí trả nợ trước hạn | earlySettlementFee / Early Settlement Fee |
| Điều chỉnh kỳ hạn trả nợ | Reschedule / Repayment Schedule Adjustment |
| Gia hạn nợ | Loan Extension |
| Nợ quá hạn | OVERDUE |
| Nợ xấu theo chính sách hệ thống | DEFAULTED / Internal Default / Bad Debt Policy |

Reschedule changes repayment dates while keeping original maturity. Loan Extension sets a later maturity. A funding deadline extension changes the funding window, not loan maturity. The current application has funding deadline extension functionality; this terminology change does not implement rescheduling or loan extension workflows.

The default configuration classifies DEFAULTED from day 91. This is an internal configurable policy. Risk tiers support classification, warnings, collection/escalation and credit score effects; rates are independently configured, not multiplied by tiers.

## Amounts at the API boundary

Official repayment schedules expose `obligation` both at loan level and on each installment. The existing fields and financial totals remain available. `normalInterest` contains unpaid normal loan interest, including `unpaidDueInterest`; clients must not add the two together.

`obligation.componentBasis = OUTSTANDING`. Where known:

```
totalOverdueObligation = overduePrincipal + unpaidDueInterest + overdueChargeTotal
overdueChargeTotal = overduePrincipalInterest + lateInterestOnUnpaidInterest
                  + violationPenalty + unclassifiedOverdueCharges
```

Components are classified only when an authoritative aggregate agrees with the available component evidence. Cumulative local accruals are not automatically outstanding amounts after partial repayment. The legacy `overdueBreakdown.overduePrincipalInterest` and `lateInterestOnUnpaidInterest` describe cumulative accrual; mobile labels them as such. If the outstanding split cannot be established, semantic components are `null` and the entire aggregate remains in `unclassifiedOverdueCharges`. Null does not mean zero. A historical default snapshot can also have `overduePrincipal` and `totalOverdueObligation` null because the overdue principal subset was not recorded.

Early Settlement quotes preserve `lateFees`, `penaltyFee`, `overdueInterest`, `accruedInterest` and all previous totals. Their additive semantic fields are authoritative response amounts. `overdueInterest` is the legacy alias for **due unpaid normal interest**, not interest on overdue principal. `lateFees`/`penaltyFee` are provider charge aggregates, not proof of a contract violation. `earlySettlementFee` remains separate and its policy, rate, base, allocation and expiry/idempotency rules are unchanged.

Payment history exposes `chargeBreakdown.componentBasis = TRANSACTION`, plus `normalInterest` and `earlySettlementFee`. Paid transaction components must not be mixed with outstanding schedule balances. Historical Decimal128 and Extended JSON representations remain readable. Non-borrower repayment records in the user history retain their original shape.

## Persisted/provider names and migration strategy

No Mongo field, collection, index, Fineract field, payment type or status is renamed or deleted. Retained legacy names include `penaltyAmount`, `penaltyDue`, `penaltyPaid`, `penaltyRemaining`, `penaltyOutstanding`, `accumulatedPenaltyUntilDefault`, `penaltyEnabled`, `penaltyBase`, `stopPenaltyAtDefault`, `penaltyStartAfterDays`, `lateFees`, `penaltyFee` and `overdueInterest`.

`creditScorePenalty` remains a score adjustment, and Fineract's `penalty` flag/charge bucket remains its upstream API classification. Neither implies a monetary contract violation in borrower copy. A search keyword such as “phí phạt” can remain as a legacy discovery synonym without being displayed as a financial label.

A future historical backfill must use transaction/charge identities, immutable ledger intervals and verified component allocations. It must retain the original aggregate and provenance, reconcile all reconstructed totals and leave ambiguous records unclassified. Do not split legacy totals proportionally or assume `penaltyAmount = overduePrincipalInterest`. No such migration is executed in this task.

Stored signed application/final PDF objects are not regenerated. New PDF rendering uses clearer clauses; immutable historical documents retain their bytes and hash. Configurable overdue rate/base values still need an explicit accepted contract policy snapshot to resolve the separately reported contract/policy mismatch.

## Investor boundary

Investment, Funding, Investor Acceptance, Investor Repayment Allocation, Investor Early Exit, Investment Transfer and Auto Invest retain their domain names and financial behavior. A shared loan status label can describe internal default without renaming an investor feature.

Admin late-interest input shows annual percentage (10 for 10%); requests retain the original fractional rate (0.1), existing maximum and normalization. The principal-rate multiplier remains a multiplier, not a percentage.
