# LOAN TIMELINE & REPAYMENT HISTORY FIX

## ROOT CAUSE 1 — TIMELINE

File: backend/scripts/seed-overdue-test-scenarios.cjs
Function: createFixture
Wrong value: submittedAt/approvedAt omitted; Mongoose createdAt was the seed execution date. getBorrowerLoanDetail.journey.submittedAt fell back to createdAt. Mobile used journey.submittedAt || loan.submittedAt.
Correct value: createdAt/submittedAt = disbursedAt - 2 days; approvedAt/fundingStartedAt = disbursedAt - 1 day; fundedAt = disbursedAt. Fineract submission/approval now use the same dates for all 20 cases.

Audit: applicationSubmittedAt is not the existing schema field; submittedAt is reused. disbursedAt/actualDisbursementDate come from the fixture disbursement date. maturityDate is the final official schedule due date. The fixture contracts remain unsigned; no contract signing date is fabricated.

The local canonical borrower activation was moved through the Fineract API from 24/09/2025 to 22/09/2025 to permit historical submission of TC10.

Additional fixture defect: TC02 omitted generated overdue charges because /charges returned an empty array. Seed now uses official totalOutstandingForPeriod. This run was repaired with a real 7,816 VND repayment on 04/10/2026; period 3 is now fully paid.

## ROOT CAUSE 2 — COMPLETION SEMANTIC

Current: closed statuses shared the generic “Khoản vay đã tất toán thành công” label.
Fixed: backend/src/modules/loan/loan-completion.ts derives completion from non-reversed Fineract repayments, obligationsMetOnDate, and matched local FULL_PAYOFF evidence. API adds completion, repaymentHistory and maturityDate. Mobile uses explicit completion labels and a scrollable payment history. Missing evidence stays UNKNOWN/null and displays “Chưa xác định”. Cured zero projections never erase collected historical charges; unavailable historical charge splits remain null.

## TC01

Submitted: 02/10/2025
Approved: 03/10/2025
Disbursed: 04/10/2025
Maturity: 04/10/2026

Completion type: SCHEDULE_COMPLETED
Installments: 12/12

Payment history:

| Kỳ | due | paid | daysLate |
|---|---|---|---|
| 1 | 04/11/2025 | 04/11/2025 | 0 |
| 2 | 04/12/2025 | 04/12/2025 | 0 |
| 3 | 04/01/2026 | 04/01/2026 | 0 |
| 4 | 04/02/2026 | 04/02/2026 | 0 |
| 5 | 04/03/2026 | 04/03/2026 | 0 |
| 6 | 04/04/2026 | 04/04/2026 | 0 |
| 7 | 04/05/2026 | 04/05/2026 | 0 |
| 8 | 04/06/2026 | 04/06/2026 | 0 |
| 9 | 04/07/2026 | 04/07/2026 | 0 |
| 10 | 04/08/2026 | 04/08/2026 | 0 |
| 11 | 04/09/2026 | 04/09/2026 | 0 |
| 12 | 04/10/2026 | 04/10/2026 | 0 |

All rows paid=true, principalPaid=principalDue, interestPaid=interestDue, daysLate=0. All overdue principal interest / late interest are zero. No early settlement evidence. Paid dates are provider allocation dates corroborated by live repayment transactions.

## MOBILE RESULT

Timeline: PASS in API and code; visual runtime UNVERIFIED.
Completion label: PASS in tests; expected “Đã hoàn tất khoản vay” / “Thanh toán đủ 12/12 kỳ theo lịch”; visual runtime UNVERIFIED.
Repayment history: PASS in API/typecheck; all rows are inside ScrollView; visual runtime UNVERIFIED.

Browser verification was blocked by “target closed while handling command” and CDP Page.navigate timeout. No screenshot or visual PASS is claimed.

## REGRESSION

TC02: PASS — due 24/09/2026, paid 04/10/2026, daysLate=10.
TC03: PASS — periods 3/4 preserved separately as OVERDUE.
TC04: PASS — period 3 principalPaid=240,416 < principalDue=1,000,000; PARTIAL; actualPaidAt unknown without period-specific transaction allocation evidence.
TC08: PASS — repaymentStatus=DEFAULTED; all 12 history rows remain available (loan.status=OVERDUE).
TC13: PASS — real scenario repayment 1,160,693 = principal 1,000,000 + interest 152,877 + provider charges 7,816; API component totals match live transaction history.
TC14: PASS — real scenario repayment 700,000 = principal 539,307 + interest 152,877 + provider charges 7,816; API component totals match live transaction history.

Backend: typecheck/build PASS; 167 tests PASS across loan-completion, loan.service, borrower-obligation-semantics.
Mobile: typecheck PASS; 12 tests PASS across loan-completion, early-settlement, terminology.
API: authenticated borrower 0900000001; all 20 submission/approval/disbursement/maturity orderings PASS; all 20 histories contain 12 rows.

Separate pre-existing benchmark results: 6 PASS / 11 FAIL / 2 BLOCKED / 1 UNVERIFIED before the TC02 repair. They include principal-first allocation mismatches, post-default accrual discrepancies, extension-flow gaps and notification checks. The overdue calculator and business formulas were not modified. The aggregate seed command exited 1 after creating all 20 fixtures; the development watcher restarted during seeding. A completely clean aggregate seed run is not claimed. The independent API verification after TC02 repair passed.

Evidence: loan-history-api-verification.json and backend/scripts/overdue-test-scenarios.json. Re-run API verification with node backend/scripts/verify-loan-history.cjs from the backend directory using node scripts/verify-loan-history.cjs. Stop the entire Nest watch process before future seeds; stop only the child server is insufficient.

## FINAL VERDICT

PARTIALLY VERIFIED — data source, API semantics, UI implementation, typechecks and related tests pass. Visual mobile acceptance and a clean full overdue benchmark run remain unverified.

No commit. No push. Backend development server restored.
