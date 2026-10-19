# KLTN P2P Lending — FINANCIAL FORMULA CATALOG

> PHASE 1 / financial source-of-truth document. Regenerated from a fresh source search on 2026-09-29. P0-1 repaired stale same-day checkpoints; P0-2 adds provider reconciliation state and amount verification; P0-3 separates actual principal, penalty start, default threshold, semantic overdue type and default snapshot.

## Document contract

- This is the financial formula source of truth; P0-1 and P0-2 preserve the documented penalty formula and policy.
- Scope: monetary storage and units; loan product/rate/schedule; funding/investment/reservation; disbursement; platform fee; repayment; overdue; penalty; default; payoff; refund; investor allocation; credit score and exposure; auto-invest; admin policy; Mobile financial display formulas; Fineract/development adapters.
- Each formula entry has Business meaning, Formula, Inputs to output, Unit and rounding, Source of truth / implementation, Configuration plane, and Status fields.
- UNKNOWN is used where source search found no implementation; no formula was invented.
- Pagination/layout calculations are excluded unless they directly change a displayed money/progress value.

## Fresh source-search coverage

- Backend loan, investment, payment, contract, financial-movement, fineract, credit-score, ai-credit, auto-invest, system-settings, schemas, adapters and config.
- Mobile investor, finance, borrower dashboard, transaction, repayment and formatting paths.
- Admin funding, overdue, platform-fee and credit-score settings.
- Fineract product, charge, schedule, repayment integration types and development adapter.
- Search families: Math.round, Math.floor, Math.ceil, annualRate, ratePerPeriod, principal, interest, fee, penalty, overdue, repayment, payoff, foreclosure, fundedAmount, reserved, refund, allocation, exposure, score, limit, balance, total, slash-12, slash-365, and admin policy field names.

## Provider evidence captured during read-only audit

- Fineract provider is configured as fineract; this local demo uses the real VND Loan penalty charge configured by `FINERACT_OVERDUE_CHARGE_ID` (the local instance returned an empty `/charges` list for the integration role, so the configured ID is preserved and validated at loan-charge POST time).
- P2P product observed: VND, 12 monthly repayments, 1.2% per month, 14.4% annual, declining balance, 30-day month/365-day year.
- Demo loan principal 10,000,000 VND: Fineract total interest 797,053 VND, expected repayment 10,797,053 VND, and foreclosure quote 10,131,064 VND on 2026-09-29.
- The rebuilt local demo `DEMO-OVERDUE-PENALTY` is 3 DPD: local accruedAmount/accruedDelta = 1,482 VND and Fineract charge 49 is posted for the same stable external ID. A missing charge configuration remains NOT_READY and never becomes an implicit zero.

---
### F-001 — LOAN PRINCIPAL MAPPING

**Business meaning:** principal = loan.amount = requestedAmount; đơn vị VND nguyên. Đây là gross principal.

**Formula:**
```text
Value
= principal = loan.amount = requestedAmount; đơn vị VND nguyên. Đây là gross principal.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** BE: [`loan.service.ts:477`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:477), `buildFineractScheduleInput`

**Configuration plane:** S/F

**Status:** **VERIFIED**

---

### F-002 — ANNUAL RATE CONVERSION

**Business meaning:** annualRate = requestedRatePerPeriod × 12; 1.2%/tháng → 14.4%/năm.

**Formula:**
```text
Value
= annualRate = requestedRatePerPeriod × 12; 1.2%/tháng → 14.4%/năm.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** BE: [`loan.service.ts:616`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:616)

**Configuration plane:** F/S

**Status:** **VERIFIED**

---

### F-003 — PRODUCT DAY-COUNT/FREQUENCY

**Business meaning:** numberOfRepayments = termMonths / repaymentEvery; lịch tháng, day-count do Fineract product quyết định.

**Formula:**
```text
Value
= numberOfRepayments = termMonths / repaymentEvery; lịch tháng, day-count do Fineract product quyết định.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** Fineract product, BE [`loan.service.ts:314`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:314)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-004 — SCHEDULED INTEREST

**Business meaning:** interest_t = openingPrincipal_t × ratePerPeriod / 100; Fineract sinh schedule declining-balance.

**Formula:**
```text
Value
= interest_t = openingPrincipal_t × ratePerPeriod / 100; Fineract sinh schedule declining-balance.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** Fineract repayment schedule, BE [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-005 — PMT

**Business meaning:** PMT = P × r × (1+r)^n / ((1+r)^n−1); dùng để tính installment annuity.

**Formula:**
```text
Value
= PMT = P × r × (1+r)^n / ((1+r)^n−1); dùng để tính installment annuity.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** BE [`reducing-balance.service.ts:16`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/reducing-balance.service.ts:16)

**Configuration plane:** H/F

**Status:** **VERIFIED**

---

### F-006 — SCHEDULED PRINCIPAL/TOTAL INSTALLMENT

**Business meaning:** principal_t = installment_t − interest_t; total_t = principal + interest + fee + penalty; kỳ cuối nhận residual.

**Formula:**
```text
Value
= principal_t = installment_t − interest_t; total_t = principal + interest + fee + penalty; kỳ cuối nhận residual.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** Fineract schedule, BE [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-007 — SCHEDULE TOTALS

**Business meaning:** totalInterest = Σ interest; totalRepayment = max(providerExpected, principal + interest + fees).

**Formula:**
```text
Value
= totalInterest = Σ interest; totalRepayment = max(providerExpected, principal + interest + fees).
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** BE [`loan.service.ts:197`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:197)

**Configuration plane:** F/S

**Status:** **VERIFIED**

---

### F-008 — PROVIDER PAYOFF ACCRUED INTEREST

**Business meaning:** Foreclosure/payoff: amount = principalOutstanding + accruedInterest + fees + penalties.

**Formula:**
```text
Value
= Foreclosure/payoff: amount = principalOutstanding + accruedInterest + fees + penalties.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** Fineract foreclosure template, BE [`loan.service.ts:4918`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4918)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-009 — INVESTMENT AMOUNT POLICY

**Business meaning:** Investment hợp lệ: 100,000 ≤ amount ≤ 2,000,000,000, bội số 100,000, VND nguyên.

**Formula:**
```text
Value
= Investment hợp lệ: 100,000 ≤ amount ≤ 2,000,000,000, bội số 100,000, VND nguyên.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investment.policy.ts:4`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.policy.ts:4)

**Configuration plane:** H

**Status:** **VERIFIED**

---

### F-010 — FUNDING DEADLINE + REMAINING FUNDING

**Business meaning:** fundingExpiresAt = fundingStartedAt + fundingDurationDays × 24h; remainingFunding = max(0, loanAmount − fundedAmount).

**Formula:**
```text
Value
= fundingExpiresAt = fundingStartedAt + fundingDurationDays × 24h; remainingFunding = max(0, loanAmount − fundedAmount).
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:244`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:244)

**Configuration plane:** A/S/H

**Status:** **VERIFIED**

---

### F-011 — EFFECTIVE REMAINING WITH RESERVATION

**Business meaning:** effectiveRemaining = max(0, principal − fundedAmount − reservedFundingAmount).

**Formula:**
```text
Value
= effectiveRemaining = max(0, principal − fundedAmount − reservedFundingAmount).
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investment.service.ts:713`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:713)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-012 — MAX ALLOWED INVESTMENT

**Business meaning:** Mobile max investment: min(remainingLoan, walletBalance), sau đó floor theo unit step. Backend còn kiểm tra provider balance/capacity riêng.

**Formula:**
```text
Value
= Mobile max investment: min(remainingLoan, walletBalance), sau đó floor theo unit step. Backend còn kiểm tra provider balance/capacity riêng.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`invest-amount.tsx:112`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-amount.tsx:112), [`investment.service.ts:467`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:467)

**Configuration plane:** H/P

**Status:** **SUSPECT**

---

### F-013 — RESERVATION CAS

**Business meaning:** Reservation CAS: fundedMinor + reservedMinor + requestedMinor ≤ principalMinor; cập nhật atomically.

**Formula:**
```text
Value
= Reservation CAS: fundedMinor + reservedMinor + requestedMinor ≤ principalMinor; cập nhật atomically.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investment.service.ts:713`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:713)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-014 — FUNDING PROGRESS

**Business meaning:** Funding progress: round(fundedAmount / loanAmount × 100). Logic này xuất hiện ở nhiều layer.

**Formula:**
```text
Value
= Funding progress: round(fundedAmount / loanAmount × 100). Logic này xuất hiện ở nhiều layer.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`invest-amount.tsx:149`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-amount.tsx:149)

**Configuration plane:** H

**Status:** **DUPLICATED**

---

### F-015 — FULLY FUNDED TRANSITION

**Business meaning:** Sau investment: nếu newFunded === loanAmount → FUNDED, ngược lại → FUNDING.

**Formula:**
```text
Value
= Sau investment: nếu newFunded === loanAmount → FUNDED, ngược lại → FUNDING.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investment.service.ts:1400`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:1400)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-016 — INVESTOR/CUSTODY BALANCE MOVEMENT

**Business meaning:** Provider movement: fromBalance -= amount, toBalance += amount; provider savings account là nguồn số dư.

**Formula:**
```text
Value
= Provider movement: fromBalance -= amount, toBalance += amount; provider savings account là nguồn số dư.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`financial-movement.service.ts:40`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/financial-movement/financial-movement.service.ts:40)

**Configuration plane:** P

**Status:** **VERIFIED**

---

### F-017 — RAW PLATFORM FEE

**Business meaning:** rawFee = round(principal × percentageRate) + fixedFee.

**Formula:**
```text
Value
= rawFee = round(principal × percentageRate) + fixedFee.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`platform-fee-policy.ts:139`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-policy.ts:139)

**Configuration plane:** A/H/S

**Status:** **VERIFIED**

---

### F-018 — PLATFORM FEE CLAMP

**Business meaning:** fee = max(minFee, min(maxFee, rawFee)); yêu cầu fee < principal.

**Formula:**
```text
Value
= fee = max(minFee, min(maxFee, rawFee)); yêu cầu fee < principal.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`platform-fee-policy.ts:139`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-policy.ts:139)

**Configuration plane:** A/S

**Status:** **VERIFIED**

---

### F-019 — NET DISBURSEMENT

**Business meaning:** netDisbursement = grossPrincipal − platformFee.

**Formula:**
```text
Value
= netDisbursement = grossPrincipal − platformFee.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`platform-fee-policy.ts:180`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-policy.ts:180)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-020 — GROSS FINERACT DISBURSEMENT

**Business meaning:** Fineract disbursement dùng transactionAmount = loan.amount, tức gross principal.

**Formula:**
```text
Value
= Fineract disbursement dùng transactionAmount = loan.amount, tức gross principal.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:3668`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:3668)

**Configuration plane:** F/S

**Status:** **VERIFIED**

---

### F-021 — SETTLEMENT SPLIT

**Business meaning:** Settlement split: borrower nhận gross − fee; platform revenue nhận fee.

**Formula:**
```text
Value
= Settlement split: borrower nhận gross − fee; platform revenue nhận fee.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`platform-fee-settlement.service.ts:21`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-settlement.service.ts:21)

**Configuration plane:** A/S/P

**Status:** **VERIFIED**

---

### F-022 — PLATFORM REVENUE

**Business meaning:** Platform revenue movement amount = accepted platform fee snapshot.

**Formula:**
```text
Value
= Platform revenue movement amount = accepted platform fee snapshot.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`platform-fee-settlement.service.ts:70`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-settlement.service.ts:70)

**Configuration plane:** S/P

**Status:** **VERIFIED**

---

### F-023 — FINERACT FEE CHARGE PATH

**Business meaning:** Backend có gửi exactFeeCharge vào Fineract qua FINERACT_PLATFORM_FEE_CHARGE_ID; nhưng loan demo Fineract hiện feeChargesCharged = 0.

**Formula:**
```text
Value
= Backend có gửi exactFeeCharge vào Fineract qua FINERACT_PLATFORM_FEE_CHARGE_ID; nhưng loan demo Fineract hiện feeChargesCharged = 0.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:381`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:381)

**Configuration plane:** E/F

**Status:** **SUSPECT**

---

### F-024 — OFFICIAL COMPONENT DUES

**Business meaning:** Component dues lấy riêng principalDue, interestDue, feeDue, penaltyDue từ Fineract schedule.

**Formula:**
```text
Value
= Component dues lấy riêng principalDue, interestDue, feeDue, penaltyDue từ Fineract schedule.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-025 — AMOUNT DUE

**Business meaning:** totalDue = max(sum(componentDue), providerReportedTotal).

**Formula:**
```text
Value
= totalDue = max(sum(componentDue), providerReportedTotal).
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-026 — REMAINING DUES

**Business meaning:** remaining = max(0, due − paid); loan đóng thì remaining về 0.

**Formula:**
```text
Value
= remaining = max(0, due − paid); loan đóng thì remaining về 0.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-027 — PAYMENT ALLOCATION ORDER

**Business meaning:** Allocation order: penalty → fees → interest → principal.

**Formula:**
```text
Value
= Allocation order: penalty → fees → interest → principal.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`development-adapters.service.ts:745`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/integrations/development-adapters.service.ts:745), Fineract strategy

**Configuration plane:** F/P

**Status:** **VERIFIED**

---

### F-028 — REMAINING PRINCIPAL

**Business meaning:** Loan principal outstanding lấy từ provider.summary.principalOutstanding.

**Formula:**
```text
Value
= Loan principal outstanding lấy từ provider.summary.principalOutstanding.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:5015`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:5015)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-029 — NORMAL INTEREST OUTSTANDING

**Business meaning:** Normal interest outstanding lấy từ Fineract summary/schedule còn lại.

**Formula:**
```text
Value
= Normal interest outstanding lấy từ Fineract summary/schedule còn lại.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:5015`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:5015)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-030 — EXACT INSTALLMENT AMOUNT

**Business meaning:** Installment payment chính xác = nextInstallment.remainingTotal; sai kỳ bị reject.

**Formula:**
```text
Value
= Installment payment chính xác = nextInstallment.remainingTotal; sai kỳ bị reject.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:4900`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4900)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-031 — ROUNDING AND UNITS

**Business meaning:** Fineract dùng VND nguyên; normalizer Math.round; legacy/mobile còn dùng số thập phân 2 chữ số.

**Formula:**
```text
Value
= Fineract dùng VND nguyên; normalizer Math.round; legacy/mobile còn dùng số thập phân 2 chữ số.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701)

**Configuration plane:** F/H

**Status:** **SUSPECT**

---

### F-032 — OVERDUE DAYS

**Business meaning:** overdueDays = max(0, floor((utcDay(asOf) − utcDay(dueDate))/DAY) − graceDays).

**Formula:**
```text
Value
= overdueDays = max(0, floor((utcDay(asOf) − utcDay(dueDate))/DAY) − graceDays).
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-calculator.ts:54`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:54)

**Configuration plane:** A/S

**Status:** **VERIFIED**

---

### F-033 — OVERDUE PRINCIPAL/BASE

**Business meaning:** principalRemaining = max(0, principalDue − principalPaid); tương tự interest; base = principalRemaining + interestRemaining.

**Formula:**
```text
Value
= principalRemaining = max(0, principalDue − principalPaid); tương tự interest; base = principalRemaining + interestRemaining.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-calculator.ts:90`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:90)

**Configuration plane:** F/S

**Status:** **VERIFIED**

---

### F-034 — OVERDUE RATES

**Business meaning:** overduePrincipalRate = min(inTermRate × multiplier, inTermRate × legalMaxMultiplier); late-interest rate cũng bị legal cap.

**Formula:**
```text
Value
= overduePrincipalRate = min(inTermRate × multiplier, inTermRate × legalMaxMultiplier); late-interest rate cũng bị legal cap.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-calculator.ts:106`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:106)

**Configuration plane:** A/legal/S

**Status:** **VERIFIED**

---

### F-035 — PENALTY ACCRUAL

**Business meaning:** rawPrincipal = previous + principalRemaining × annualRate × days / 365; rawLate = previous + interestRemaining × lateRate × days / 365; accrued = floor tổng.

**Formula:**
```text
Value
= rawPrincipal = previous + principalRemaining × annualRate × days / 365; rawLate = previous + interestRemaining × lateRate × days / 365; accrued = floor tổng.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-calculator.ts:120`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:120)

**Configuration plane:** A/S

**Status:** **VERIFIED**

---

### F-036 — PENALTY CAPS

**Business meaning:** configuredCap = floor(originalBase × maxPercent / 100); final accrual bị chặn bởi configured cap và legal cap.

**Formula:**
```text
Value
= configuredCap = floor(originalBase × maxPercent / 100); final accrual bị chặn bởi configured cap và legal cap.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-calculator.ts:148`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:148)

**Configuration plane:** A/legal/S

**Status:** **VERIFIED**

---

### F-037 — OVERDUE STATUS/DEFAULT TIER

**Business meaning:** Tier: 1–5 OVERDUE, 6–30 DELINQUENT, 31–60 SERIOUS, 61–90 CRITICAL, 91+ DEFAULTED.

**Formula:**
```text
Value
= Tier: 1–5 OVERDUE, 6–30 DELINQUENT, 31–60 SERIOUS, 61–90 CRITICAL, 91+ DEFAULTED.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-policy.types.ts:21`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/system-settings/overdue-policy.types.ts:21)

**Configuration plane:** A/S

**Status:** **VERIFIED**

---

### F-038 — PROVIDER/LOCAL PENALTY RECONCILIATION

**Business meaning:** Backend calculator tạo projected penalty; sau khi charge được Fineract xác nhận đúng amount thì Fineract là source of truth cho penalty phải trả. Charge chưa thể reconcile không được coi là 0.

**Formula:**
```text
Value
= projectedPenalty = local overdue calculator accruedDelta
externalId = overdue:{loanId}:{installmentNumber}:{UTC day}
providerPenalty = Fineract charge amount after exact amount verification
reconciliationState ∈ {PROJECTED, NOT_READY, POSTING, POSTED, PAID, PROVIDER_MANAGED}
missing FINERACT_OVERDUE_CHARGE_ID → NOT_READY (payoff remains blocked)
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-servicing.service.ts:220`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:220), [`overdue-servicing.service.ts:433`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:433), [`overdue-servicing.service.ts:482`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:482)

**Configuration plane:** E/F/P

**Status:** **VERIFIED**

---

### F-081 — FINERACT PENALTY POSTING IDEMPOTENCY AND AMOUNT CHECK

**Business meaning:** Mỗi daily overdue checkpoint có một external idempotency key ổn định. Retry tìm lại charge theo key; chỉ chuyển POSTED/PAID khi provider trả đúng số tiền projected. Timeout sau khi provider commit không tạo charge thứ hai.

**Formula:**
```text
expectedProviderAmount = checkpoint.accruedDelta
providerAmountVerified = round(providerCharge.amount) = expectedProviderAmount
retry = find provider charge by externalId before POST
provider commit timeout + recovery hit = mark POSTED/PAID
provider mismatch/unavailable = NOT_READY with reconciliationError; payoff blocked
local Fineract build with resourceId-only/empty charge-list response:
  providerPenaltyDelta = afterLoan.summary.penaltyChargesOutstanding
                       − beforeLoan.summary.penaltyChargesOutstanding
  providerPenaltyDelta = expectedProviderAmount
duplicate externalId retry + unchanged provider row = recover the same key
```

**Inputs → output:** Daily ledger checkpoint and configured Fineract charge → reconciled provider penalty state.

**Unit and rounding:** VND integer, rounded with the existing `amount()` normalization; no rate/base change.

**Source of truth / implementation:** [`overdue-servicing.service.ts:433`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:433), [`overdue-servicing.service.ts:482`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:482), [`http-adapters.service.ts:1337`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/integrations/http-adapters.service.ts:1337), [`overdue-ledger.schema.ts:90`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/schemas/overdue-ledger.schema.ts:90), [`loan.service.ts:4941`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4941)

**Configuration plane:** E/F/H

**Status:** **VERIFIED**

---

### F-039 — SAME-DAY LEDGER DELTA RECONCILIATION

**Business meaning:** Daily reconciliation dùng checkpoint trước đó làm baseline; checkpoint cùng ngày là row đích để reconcile. Nếu row cùng ngày stale (kể cả accruedAmount = 0), row được cập nhật theo số tích lũy đúng; nếu row đã đúng thì rerun không tạo delta mới.

**Formula:**
```text
Value
= previousAccrued = checkpoint.accruedAmount của ngày trước
expectedAccruedDelta = max(0, calculatedAccruedAmount − previousAccrued)
same-day stale row → cập nhật accruedAmount/accruedDelta theo calculation
same-day fresh row → newAccrualDelta = 0
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-servicing.service.ts:130`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:130), [`overdue-servicing.service.ts:299`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:299)

**Configuration plane:** H

**Status:** **VERIFIED**

---

### F-040 — PAYOFF TOTAL

**Business meaning:** Payoff total = principal + interest + fees + penalties, kiểm tra khớp với Fineract quote.

**Formula:**
```text
Value
= Payoff total = principal + interest + fees + penalties, kiểm tra khớp với Fineract quote.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:4918`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4918)

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-041 — ACCRUED VS OVERDUE SPLIT

**Business meaning:** overdueInterest = min(providerInterest, unpaidScheduledInterestDue <= now); accruedInterest = interestPortion − overdueInterest. Cutoff dùng now, không luôn dùng transaction date.

**Formula:**
```text
Value
= overdueInterest = min(providerInterest, unpaidScheduledInterestDue <= now); accruedInterest = interestPortion − overdueInterest. Cutoff dùng now, không luôn dùng transaction date.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:5005`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:5005)

**Configuration plane:** F/H

**Status:** **SUSPECT**

---

### F-042 — EARLY SETTLEMENT FEE

**Business meaning:** Không tìm thấy công thức early-settlement fee riêng.

**Formula:**
```text
Value
= Không tìm thấy công thức early-settlement fee riêng.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** Không có branch/formula tương ứng

**Configuration plane:** —

**Status:** **UNKNOWN**

---

### F-043 — MATURED PAYOFF

**Business meaning:** Không có branch matured payoff riêng; payoff hiện dùng foreclosure chung.

**Formula:**
```text
Value
= Không có branch matured payoff riêng; payoff hiện dùng foreclosure chung.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:4918`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4918)

**Configuration plane:** F

**Status:** **UNKNOWN**

---

### F-044 — DEBT AT DEFAULT

**Business meaning:** Historical audit row. Before P0-3 there was no debt snapshot; after P0-3 the implemented rule is F-085.

**Formula:**
```text
BEFORE
= no persisted default debt snapshot
AFTER
= totalDebtAtDefault = principalOutstanding + normalInterestOutstanding
  + overdueInterestOutstanding + penaltyOutstanding + unpaidFees
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`loan.service.ts:5037`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:5037), `buildDefaultDebtSnapshot`; superseded by F-085.

**Configuration plane:** —

**Status:** **VERIFIED** (superseded by F-085)

---

### F-045 — POST-DEFAULT FREEZE/ACCRUAL

**Business meaning:** Historical audit row. Before P0-3 local DEFAULTED was sticky without an explicit freeze; after P0-3 local penalty freeze is controlled by F-086 while Fineract remains provider authority.

**Formula:**
```text
BEFORE
= penalty accrual continued after DEFAULTED
AFTER
= chargeableIntervalDays = 0 when stopPenaltyAtDefault = true
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`overdue-calculator.ts:126`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:126), `stopPenaltyAtDefault`; superseded by F-086.

**Configuration plane:** S/P

**Status:** **VERIFIED** (superseded by F-086; provider normal-interest alignment remains a review item)

---

### F-046 — INVESTOR PRINCIPAL SHARE

**Business meaning:** investorPrincipalShare = totalPrincipalPaid × investmentAmount / totalCommitted; sau đó largest remainder và cap.

**Formula:**
```text
Value
= investorPrincipalShare = totalPrincipalPaid × investmentAmount / totalCommitted; sau đó largest remainder và cap.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investor-repayment-allocation.service.ts:107`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:107)

**Configuration plane:** P/S

**Status:** **VERIFIED**

---

### F-047 — INVESTOR INTEREST SHARE

**Business meaning:** investorInterestShare = totalInterestPaid × investmentAmount / totalCommitted.

**Formula:**
```text
Value
= investorInterestShare = totalInterestPaid × investmentAmount / totalCommitted.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investor-repayment-allocation.service.ts:107`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:107)

**Configuration plane:** P/S

**Status:** **VERIFIED**

---

### F-048 — LARGEST-REMAINDER ROUNDING

**Business meaning:** Mỗi share ban đầu floor(total × amount / denominator); phần dư +1 theo remainder lớn nhất, tie theo investment id.

**Formula:**
```text
Value
= Mỗi share ban đầu floor(total × amount / denominator); phần dư +1 theo remainder lớn nhất, tie theo investment id.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investor-repayment-allocation.service.ts:270`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:270)

**Configuration plane:** H

**Status:** **VERIFIED**

---

### F-049 — PRINCIPAL CAP/REALLOCATION

**Business meaning:** Cap principal share: ≤ investedAmount − principalReturned; overflow được phân bổ lại.

**Formula:**
```text
Value
= Cap principal share: ≤ investedAmount − principalReturned; overflow được phân bổ lại.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investor-repayment-allocation.service.ts:300`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:300)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-050 — INVESTOR BALANCE/RETURN UPDATE

**Business meaning:** Movement settlement → investor; cập nhật principalReturned, interestReceived, totalReceived.

**Formula:**
```text
Value
= Movement settlement → investor; cập nhật principalReturned, interestReceived, totalReceived.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investor-repayment-allocation.service.ts:343`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:343)

**Configuration plane:** P

**Status:** **VERIFIED**

---

### F-051 — PENALTY/FEE INVESTOR SHARE

**Business meaning:** Investor return hiện đặt feeAmount=0, penaltyAmount=0; không có policy chia penalty/fee cho investor.

**Formula:**
```text
Value
= Investor return hiện đặt feeAmount=0, penaltyAmount=0; không có policy chia penalty/fee cho investor.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investor-repayment-allocation.service.ts:343`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:343)

**Configuration plane:** —

**Status:** **UNKNOWN**

---

### F-052 — MOBILE/BACKEND EXPECTED-RETURN FORMULAS

**Business meaning:** Mobile dùng đồng thời simple-interest, annuity và straight-line; backend expectedInterest còn pro-rata theo principal. Đây là display formula, không phải provider settlement.

**Formula:**
```text
Value
= Mobile dùng đồng thời simple-interest, annuity và straight-line; backend expectedInterest còn pro-rata theo principal. Đây là display formula, không phải provider settlement.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`invest-amount.tsx:112`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-amount.tsx:112), [`investment.service.ts:303`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:303)

**Configuration plane:** H

**Status:** **WRONG**

---

### F-053 — REFUND PER INVESTMENT

**Business meaning:** refundAmount = investment.amount − investment.refundedAmount; chuyển settlement → investor; full amount mới thành REFUNDED.

**Formula:**
```text
Value
= refundAmount = investment.amount − investment.refundedAmount; chuyển settlement → investor; full amount mới thành REFUNDED.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`funding-lifecycle.service.ts:371`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/funding-lifecycle.service.ts:371)

**Configuration plane:** P/S

**Status:** **VERIFIED**

---

### F-054 — LOAN REFUND TOTAL/BATCH

**Business meaning:** Loan refund batch tổng = Σ refundItem.amount; một batch cho mỗi loan/reason.

**Formula:**
```text
Value
= Loan refund batch tổng = Σ refundItem.amount; một batch cho mỗi loan/reason.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`funding-lifecycle.service.ts:371`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/funding-lifecycle.service.ts:371)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-055 — REFUND CUSTODY/INVESTOR BALANCES + IDEMPOTENCY

**Business meaning:** Idempotency dựa trên external reference; movement retry an toàn; provider balance là nguồn số dư.

**Formula:**
```text
Value
= Idempotency dựa trên external reference; movement retry an toàn; provider balance là nguồn số dư.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`funding-lifecycle.service.ts:483`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/funding-lifecycle.service.ts:483)

**Configuration plane:** P

**Status:** **VERIFIED**

---

### F-056 — CREDIT EXPOSURE

**Business meaning:** usedExposure = outstandingExposure + reservedExposure; available = hasDefaulted ? 0 : max(0, totalLimit − usedExposure).

**Formula:**
```text
Value
= usedExposure = outstandingExposure + reservedExposure; available = hasDefaulted ? 0 : max(0, totalLimit − usedExposure).
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`borrowing-capacity.service.ts:50`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/borrowing-capacity.service.ts:50)

**Configuration plane:** A/P

**Status:** **VERIFIED**

---

### F-057 — RESERVATION EXPOSURE

**Business meaning:** reservedExposure = Σ active reservations; reservation được kiểm tra atomically.

**Formula:**
```text
Value
= reservedExposure = Σ active reservations; reservation được kiểm tra atomically.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`borrowing-capacity.service.ts:186`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/borrowing-capacity.service.ts:186)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-058 — CONTRACT TERMS SNAPSHOT

**Business meaning:** Contract snapshot lưu amount, annual rate, gross/net disbursement, platform fee, total interest/repayment và schedule rows.

**Formula:**
```text
Value
= Contract snapshot lưu amount, annual rate, gross/net disbursement, platform fee, total interest/repayment và schedule rows.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`contract.service.ts:1990`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/contract/contract.service.ts:1990)

**Configuration plane:** S

**Status:** **VERIFIED**

---

### F-059 — AUTO-INVEST REPAYMENT COUNTERS

**Business meaning:** Auto-invest: nextActivePrincipal=max(0, activePrincipal−principalReturned); remainingCapacity=max(0,totalBudget−nextActivePrincipal−reserved); reinvestable return = principal + interest nếu bật.

**Formula:**
```text
Value
= Auto-invest: nextActivePrincipal=max(0, activePrincipal−principalReturned); remainingCapacity=max(0,totalBudget−nextActivePrincipal−reserved); reinvestable return = principal + interest nếu bật.
```

**Inputs → output:** Formula inputs identified in the expression above → financial value described by the source function.

**Unit and rounding:** As implemented by the cited source; see the source-of-truth note. VND values are provider integer or Mongo Decimal128 as indicated by the implementation.

**Source of truth / implementation:** [`investor-repayment-allocation.service.ts:30`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:30)

**Configuration plane:** A/S

**Status:** **VERIFIED**

---

### F-060 — MONEY STORAGE NORMALIZATION

**Business meaning:** Chuẩn hóa tiền trước khi lưu Decimal128.

**Formula:**
```text
storedDecimal = normalizeDecimal(input, scale)
Reject nếu fraction dài hơn scale.
```

**Inputs → output:** number/string → Decimal128

**Unit and rounding:** Không round; pad fraction đến scale.

**Source of truth / implementation:** backend/src/common/utils/decimal.util.ts — toDecimal128()/normalizeDecimal()

**Configuration plane:** H/S

**Status:** **VERIFIED**

**Audit note:** Mongo money thường scale 2; provider VND dùng integer.

---

### F-061 — SCALED INTEGER MONEY

**Business meaning:** So sánh/CAS tiền bằng integer scaled.

**Formula:**
```text
scaled = BigInt(normalizedWhole + normalizedFraction)
value = scaled / 10^scale
```

**Inputs → output:** Decimal128/number/string → bigint scaled

**Unit and rounding:** Không floating-point rounding.

**Source of truth / implementation:** backend/src/common/utils/decimal.util.ts — decimalToScaledInteger()/scaledIntegerToDecimal()

**Configuration plane:** H/S

**Status:** **VERIFIED**

**Audit note:** Funding reservation và refund dùng path này.

---

### F-062 — SAFE MONEY NUMBER

**Business meaning:** Đổi Decimal128 sang number khi gọi provider.

**Formula:**
```text
result = Number(decimal.toString())
Reject nếu result không finite.
```

**Inputs → output:** Decimal128 → safe number

**Unit and rounding:** Không round; reject overflow/NaN.

**Source of truth / implementation:** backend/src/common/utils/decimal.util.ts — decimalToSafeNumber()

**Configuration plane:** H

**Status:** **VERIFIED**

**Audit note:** Provider payload phải là giá trị an toàn trong JavaScript.

---

### F-063 — EFFECTIVE PRINCIPAL LIMIT

**Business meaning:** Kết hợp loan product, score band và exposure.

**Formula:**
```text
effectiveMax = min(product.maxPrincipal, borrowerMaxPrincipal, availableBorrowingLimit)
```

**Inputs → output:** Product + credit + exposure → max principal

**Unit and rounding:** VND integer.

**Source of truth / implementation:** backend/src/modules/loan/loan.service.ts — validateLoanInput()/eligibility

**Configuration plane:** F/A/S

**Status:** **VERIFIED**

**Audit note:** Được kiểm tra lại khi submit.

---

### F-064 — PRINCIPAL STEP VALIDATION

**Business meaning:** Principal phải là bội số currency/product.

**Formula:**
```text
amount % principalStep === 0
```

**Inputs → output:** Requested amount + product step → pass/fail

**Unit and rounding:** Không tự round.

**Source of truth / implementation:** backend/src/modules/loan/loan.service.ts — validateLoanInput()

**Configuration plane:** F

**Status:** **VERIFIED**

**Audit note:** Step lấy từ product.inMultiplesOf hoặc currency.

---

### F-065 — DEV PERCENTAGE CHARGE

**Business meaning:** Mô phỏng fee trong development adapter.

**Formula:**
```text
percent charge = principal × amountOrPercentage / 100
flat charge = amountOrPercentage
```

**Inputs → output:** DEV charge + principal → fee

**Unit and rounding:** Adapter rounds schedule money to 2 decimals.

**Source of truth / implementation:** backend/src/integrations/development-adapters.service.ts — schedule builder

**Configuration plane:** H/P

**Status:** **DUPLICATED**

**Audit note:** Có thể khác real Fineract charge semantics.

---

### F-066 — CREDIT SCORE NORMALIZATION

**Business meaning:** Đưa score null/invalid về default.

**Formula:**
```text
score = invalid or non-finite ? 500 : Number(input)
```

**Inputs → output:** Stored score → normalized score

**Unit and rounding:** Integer score expected.

**Source of truth / implementation:** backend/src/modules/credit-score/policies/credit-score.policy.ts — normalizeP2pCreditScore()

**Configuration plane:** H/S

**Status:** **VERIFIED**

**Audit note:** Default score 500.

---

### F-067 — CREDIT SCORE BAND

**Business meaning:** Map score thành rating và limits.

**Formula:**
```text
band = first band where minimumScore ≤ score ≤ maximumScore
```

**Inputs → output:** Score → P2P credit band

**Unit and rounding:** Integer boundaries.

**Source of truth / implementation:** backend/src/modules/credit-score/policies/credit-score.policy.ts — getCreditBand()

**Configuration plane:** A/H

**Status:** **VERIFIED**

**Audit note:** Bands are validated non-overlapping.

---

### F-068 — MAX LOAN BY SCORE

**Business meaning:** Per-loan cap theo credit band.

**Formula:**
```text
maxLoanAmount = band.maxLoanAmount or 0
```

**Inputs → output:** Band → VND limit

**Unit and rounding:** VND integer.

**Source of truth / implementation:** backend/src/modules/credit-score/policies/credit-score.policy.ts — getMaxLoanAmountForCreditScore()

**Configuration plane:** A/S

**Status:** **VERIFIED**

**Audit note:** Current default bands span score 403–706.

---

### F-069 — OVERDUE CREDIT SCORE DELTA

**Business meaning:** Trừ điểm một lần khi vượt tier.

**Formula:**
```text
newScore = max(403, previousScore + requestedDelta)
requestedDelta must be a non-positive safe integer
```

**Inputs → output:** Previous score + tier delta → new score/history

**Unit and rounding:** Integer, floor at 403.

**Source of truth / implementation:** backend/src/modules/credit-score/overdue-credit-score.service.ts — applyTierTransition()

**Configuration plane:** A/S

**Status:** **VERIFIED**

**Audit note:** Unique history key loanId+tierId.

---

### F-070 — INTERNAL CREDIT HISTORY YEARS

**Business meaning:** Tạo credit-history feature cho AI.

**Formula:**
```text
completedYears = calendar years minus one if anniversary not reached
years = max(completedYears, 2)
```

**Inputs → output:** Earliest actual disbursement + asOf → years

**Unit and rounding:** Integer years.

**Source of truth / implementation:** backend/src/modules/loan/borrower-credit-history-derivation.service.ts — derive()

**Configuration plane:** H/S

**Status:** **VERIFIED**

**Audit note:** Không dùng registration date.

---

### F-071 — AI AUTO-APPROVAL DECISION

**Business meaning:** Chọn AUTO/ASSISTED/MANUAL theo PD và policy.

**Formula:**
```text
invalid PD or blockers → MANUAL/PENDING
PD < threshold and amount < limit → AUTO/APPROVED
otherwise → ASSISTED or MANUAL
```

**Inputs → output:** AI PD + amount + blockers → decision

**Unit and rounding:** PD decimal [0,1]; amount VND.

**Source of truth / implementation:** backend/src/modules/loan/loan-decision.policy.ts — evaluateLoanDecision()

**Configuration plane:** A/S

**Status:** **VERIFIED**

**Audit note:** AI class không trực tiếp quyết định.

---

### F-072 — ACTIVE LOAN COUNT

**Business meaning:** Đếm servicing loan và reservation đang mở.

**Formula:**
```text
activeLoanCount = activeServicingLoanCount + reservations.length
```

**Inputs → output:** Live loans + reservations → count

**Unit and rounding:** Integer count.

**Source of truth / implementation:** backend/src/modules/loan/borrowing-capacity.service.ts — buildBorrowingCapacity()

**Configuration plane:** A/P/S

**Status:** **VERIFIED**

**Audit note:** Compared with maxConcurrentLoans.

---

### F-073 — AUTO-INVEST BORROWER EXPOSURE AND MATCH

**Business meaning:** Giới hạn vốn auto-invest ở cùng borrower và loan.

**Formula:**
```text
borrowerExposure = sum(investment.amount − principalReturned)
borrowerCapacity = perBorrowerLimit − borrowerExposure
amount = min(perLoanAmount, borrowerCapacity, eligibleAmount, totalBudget − activePrincipal − reservedAmount, loanRemaining)
```

**Inputs → output:** Mandate + existing investments + loan remainder → auto-invest amount

**Unit and rounding:** VND; ignore when amount < 100,000.

**Source of truth / implementation:** backend/src/modules/auto-invest/auto-invest-matching.service.ts — reserveAndInvest()

**Configuration plane:** A/S

**Status:** **VERIFIED**

**Audit note:** CAS update protects counters.

---

### F-074 — AUTO-INVEST TOP-UP ASSIGNABLE

**Business meaning:** Số dư savings có thể đưa vào eligible pool.

**Formula:**
```text
walletAssignable = max(0, availableBalance − eligibleAmount − reservedAmount)
maximumTopUp = max(0, totalBudget − activePrincipal − reservedAmount − eligibleAmount)
```

**Inputs → output:** Savings balance + mandate counters → assignable/top-up cap

**Unit and rounding:** VND integer/multiple policy.

**Source of truth / implementation:** backend/src/modules/auto-invest/auto-invest.service.ts — topUp()

**Configuration plane:** P/S

**Status:** **VERIFIED**

**Audit note:** Checks source account ACTIVE and idempotency.

---

### F-075 — AUTO-INVEST RETURN CAPACITY

**Business meaning:** Tính capacity sau investor repayment.

**Formula:**
```text
nextActivePrincipal = max(0, activePrincipal − principalReturned)
remainingCapacity = max(0, totalBudget − nextActivePrincipal − reservedAmount)
reinvestableReturn = autoReinvest ? principalReturned + interestReturned : 0
```

**Inputs → output:** Return counters + mandate → reinvest capacity

**Unit and rounding:** VND integer.

**Source of truth / implementation:** backend/src/modules/payment/investor-repayment-allocation.service.ts — auto-invest counters

**Configuration plane:** A/S

**Status:** **VERIFIED**

**Audit note:** Eligible amount is capped by remaining capacity.

---

### F-076 — AUTO-DISBURSEMENT THRESHOLD

**Business meaning:** Chọn auto hay manual disbursement.

**Formula:**
```text
auto = enabled && finite(amount) && finite(threshold) && amount >= 0 && amount < threshold
```

**Inputs → output:** Amount + threshold → boolean

**Unit and rounding:** VND integer, strict less-than.

**Source of truth / implementation:** backend/src/modules/loan/loan-disbursement.policy.ts — shouldAutoDisburse()

**Configuration plane:** A/S

**Status:** **VERIFIED**

**Audit note:** Default threshold 30,000,000.

---

### F-077 — EXPECTED DISBURSEMENT DATE

**Business meaning:** Ngày dự kiến hiển thị, không phải actual provider date.

**Formula:**
```text
expectedDate = startOfDay(businessDate) + 1 calendar day
```

**Inputs → output:** Business date → expected date

**Unit and rounding:** Date-only.

**Source of truth / implementation:** backend/src/modules/loan/loan-disbursement.policy.ts — deriveExpectedDisbursementDate()

**Configuration plane:** H/S

**Status:** **VERIFIED**

**Audit note:** Actual date comes from Fineract.

---

### F-078 — ADMIN POLICY VALIDATION

**Business meaning:** Kiểm tra các giá trị tài chính do admin nhập.

**Formula:**
```text
fee tiers have one enabled non-overlapping range
overdue days are ordered
credit bands do not overlap
fundingDurationDays is an integer in [1,365]
```

**Inputs → output:** Admin policy document → accepted/rejected setting

**Unit and rounding:** Money integer; scores/days integer; rates finite.

**Source of truth / implementation:** backend/src/modules/system-settings/system-settings.service.ts; platform-fee-policy.ts; overdue-policy.service.ts

**Configuration plane:** A

**Status:** **VERIFIED**

**Audit note:** Server validation is the persisted-setting authority.

---

### F-079 — MOBILE REPAYMENT FALLBACK

**Business meaning:** Fallback display khi chưa có official schedule.

**Formula:**
```text
fallbackInstallment = round(amount / term + amount × annualRate / 100 / 12)
fallbackInterest = round(amount × annualRate / 100 / 12 × term)
```

**Inputs → output:** Loan snapshot → display repayment

**Unit and rounding:** VND integer; straight-line approximation.

**Source of truth / implementation:** mobile/src/features/finance/components/borrower-loan-detail-screen.tsx

**Configuration plane:** MO/H

**Status:** **WRONG**

**Audit note:** Official Fineract schedule should be used when available.

---

### F-080 — DEFAULTED BORROWING BLOCK

**Business meaning:** Defaulted borrower không còn available borrowing limit.

**Formula:**
```text
availableBorrowingLimit = hasDefaultedLoan ? 0 : max(0, totalLimit − usedExposure)
```

**Inputs → output:** Default flag + exposure → available limit

**Unit and rounding:** VND integer.

**Source of truth / implementation:** backend/src/modules/loan/borrowing-capacity.service.ts — buildBorrowingCapacity()

**Configuration plane:** A/S/P

**Status:** **VERIFIED**

**Audit note:** Loan.status has no separate DEFAULTED enum; repaymentStatus carries tier.

---

### F-082 — ACTUAL OUTSTANDING PRINCIPAL (P0-3)

**Business meaning:** Scheduled principal is a due component of an installment. Actual outstanding principal changes only after a principal payment is recorded and Fineract confirms the remaining balance.

**Formula:**
```text
BEFORE (ambiguous fallback): remainingPrincipal = sum(principalDue − principalPaid)
AFTER (actual): actualOutstandingPrincipal = Fineract.summary.principalOutstanding
                   or max(0, originalPrincipal − principalActuallyPaid) when provider summary is unavailable
```

**Inputs → output:** Fineract loan summary / original principal / completed principal payments → actual outstanding principal; schedule fields remain separately exposed as scheduledRemainingPrincipal.

**Unit and rounding:** VND integer from provider; Mongo stores Decimal128.

**Source of truth / implementation:** BE [`loan.service.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts), `syncLoanServicing`, `normalizeOfficialRepaymentSchedule`, `calculateActualOutstandingPrincipal`; Fineract summary is authoritative.

**Configuration plane:** F

**Status:** **VERIFIED**

---

### F-083 — PENALTY START THRESHOLD (P0-3)

**Business meaning:** Penalty starts on the first overdue day after the configured grace period. The displayed absolute start day is derived from the grace period; Admin cannot configure a second threshold.

**Formula:**
```text
BEFORE: penaltyStartAfterDays could be edited independently from gracePeriodDays
AFTER:  penaltyStartDay = gracePeriodDays + 1
        chargeableDays = max(0, totalDPD − penaltyStartDay + 1)
                      = max(0, totalDPD − gracePeriodDays)
```

**Inputs → output:** Due date, as-of date, gracePeriodDays → derived penalty start day and chargeable penalty interval days.

**Unit and rounding:** Calendar DPD; integer days; 365-day annual denominator remains unchanged.

**Source of truth / implementation:** BE [`overdue-calculator.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts), [`overdue-servicing.service.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts); admin policy [`overdue-policy.types.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/system-settings/overdue-policy.types.ts).

**Configuration plane:** A/S

**Status:** **VERIFIED**

**Audit note:** When `penaltyBase=LOAN_PRINCIPAL_OUTSTANDING`, the loan base is allocated across overdue installments by each installment's remaining principal so it is not charged once per installment.

---

### F-084 — DEFAULT THRESHOLD (P0-3)

**Business meaning:** DEFAULTED is a distinct policy transition whose start day is controlled by the DEFAULTED tier. The API's `defaultAfterDays` is a derived compatibility value, never an independent input.

**Formula:**
```text
BEFORE: DEFAULTED when the final overdue tier (implicitly 91 DPD) matched
AFTER:  defaultAfterDays = DEFAULTED tier.minOverdueDays
        DEFAULTED when unpaid overdue debt exists and DPD >= defaultAfterDays
        with validation defaultAfterDays >= penaltyStartAfterDays
```

**Inputs → output:** DPD, unpaid installment base, policy thresholds → repaymentStatus DEFAULTED or a pre-default risk tier.

**Unit and rounding:** Integer calendar days.

**Source of truth / implementation:** BE [`overdue-servicing.service.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts), [`overdue-policy.service.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/system-settings/overdue-policy.service.ts).

**Configuration plane:** A/S

**Status:** **VERIFIED**

---

### F-085 — DEFAULT DEBT SNAPSHOT (P0-3)

**Business meaning:** Capture the debt components exactly once when a loan first becomes DEFAULTED.

**Formula:**
```text
principalOutstanding       = Fineract.summary.principalOutstanding
normalInterestOutstanding  = Σ max(0, interestDue − interestPaid)
overdueInterestOutstanding = reconciled unpaid-interest penalty component
penaltyOutstanding         = reconciled provider penalty (or local projected fallback)
unpaidFees                 = Σ max(0, feeChargesDue − feeChargesPaid)
totalDebtAtDefault         = principalOutstanding + normalInterestOutstanding
                             + overdueInterestOutstanding + penaltyOutstanding + unpaidFees
```

**Inputs → output:** Fineract summary/schedule + local overdue projection → immutable `defaultDebtSnapshot` and `defaultedAt`.

**Unit and rounding:** VND integer; snapshot is Mixed evidence with policy revision.

**Source of truth / implementation:** BE [`loan.service.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts), `buildDefaultDebtSnapshot` and `captureDefaultDebtSnapshot`; atomic `defaultedAt:null` predicate makes capture idempotent.

**Configuration plane:** A/F

**Status:** **VERIFIED**

---

### F-086 — POST-DEFAULT ACCRUAL STOP (P0-3)

**Business meaning:** Policy controls whether new local penalty accrual continues after the default snapshot. Existing accrued/provider-posted charges remain payable.

**Formula:**
```text
BEFORE: penalty accrual continued because only repaymentStatus was sticky
AFTER:  chargeableIntervalDays = 0 when defaulted && stopPenaltyAtDefault
        normal interest remains a Fineract-serviced balance; stopNormalInterestAtDefault
        is persisted policy metadata and must be aligned with provider servicing policy.
```

**Inputs → output:** Default marker + policy switches → local accrual interval and snapshot freeze behavior.

**Unit and rounding:** Integer days; no change to annual rate or cap formula.

**Source of truth / implementation:** BE [`overdue-calculator.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts), [`loan.schema.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/schemas/loan.schema.ts).

**Configuration plane:** A/S/F

**Status:** **VERIFIED**

---

### F-087 — OVERDUE SEMANTIC TYPE (P0-3)

**Business meaning:** Risk tier (`repaymentStatus`) and business semantic (`overdueType`) are separate.

**Formula:**
```text
overdueType = INSTALLMENT_OVERDUE when an overdue installment has a future unpaid installment
overdueType = LOAN_MATURITY_OVERDUE when all remaining unpaid schedule dates are past
overdueType = DEFAULTED after the default threshold
```

**Inputs → output:** Fineract schedule + DPD/default transition → explicit semantic label.

**Unit and rounding:** Date-only comparison; no monetary rounding.

**Source of truth / implementation:** BE [`overdue-servicing.service.ts`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts), `project`; persisted on Loan as `overdueType`.

**Configuration plane:** F/A

**Status:** **VERIFIED**

---

## FRESH-SEARCH ADDENDUM SUMMARY

The 21 entries F-060 through F-080 were added after a new source search. They cover decimal money primitives, product limits, credit score bands, AI decision policy, auto-invest matching/top-up, disbursement policy, admin validation, and Mobile fallback formulas. F-081 records the P0-2 provider reconciliation contract. F-082 through F-087 record the P0-3 domain rules.

---



# Self-audit

- Formula entries: **87**.
- Status counts: VERIFIED **76**, SUSPECT **4**, WRONG **2**, DUPLICATED **2**, UNKNOWN **3**.
- Required-field check: PASS — every formula has all mandatory fields.
- Fresh search check: PASS — the prior 59 source rows were re-read and F-060 through F-080 were added from fresh source search.
- Code/DB/config change check: PASS — P0-2 changed reconciliation state/config validation/tests and this catalog only; penalty rate/base and Fineract tenant data were not changed.

## Source-of-truth matrix

| Financial value | Canonical owner |
|---|---|
| Principal before disbursement | Mongo accepted loan snapshot |
| Principal outstanding after disbursement | Fineract loan summary |
| Official scheduled interest/installments | Fineract repayment schedule |
| Payoff/accrued interest | Fineract foreclosure template |
| Platform fee | Backend policy quote + accepted loan snapshot |
| Borrower net payout/platform revenue | Backend settlement service + provider movements |
| Overdue projected penalty | Backend calculator + overdue ledger |
| Posted penalty | Fineract charge/transaction after configured charge ID |
| Investor returns | Fineract transaction breakdown + Backend allocation service |
| Refund | Funding lifecycle + refund batch/items + financial movement |
| Borrower credit exposure | Live Fineract outstanding + Mongo reservations |
| Mobile forecasts | Display-only; never financial source of truth |

## Material conflicts requiring review before Phase 2

1. F-023 platform-fee provider charge path is SUSPECT: provider demo data reports zero fee charges and charge listing is empty.
2. F-052 mobile/backend expected-return formulas are WRONG/DUPLICATED across display layers.
3. F-041 payoff accrued/overdue split is SUSPECT because cutoff uses current now.
4. F-086 still requires provider-side alignment if `stopNormalInterestAtDefault=true`; Fineract remains the payoff authority.
5. F-051 has UNKNOWN investor fee/penalty allocation formula; investor return records fee and penalty as zero.
6. Rounding is not uniform: Fineract/provider uses integer VND while legacy/mobile paths use two-decimal or approximate formulas.

## Evidence calculation

    Principal = 10,000,000 VND
    Rate = 1.2%/month = 14.4%/year
    Term = 12 months
    Theoretical PMT approximately 899,754.33 VND
    Fineract total interest = 797,053 VND
    Fineract total repayment = 10,797,053 VND
    Default platform fee = 70,000 percentage + 50,000 fixed = 120,000 VND
    Net borrower disbursement = 9,880,000 VND; debt principal remains 10,000,000 VND
    3 DPD estimate approximately 1,384 principal penalty + 99 late-interest = 1,482 VND
    Fineract foreclosure quote = 10,131,064 VND

## Phase gate

**PHASE 1 COMPLETE.** This catalog remains the source of truth. F-039 records the P0-1 same-day checkpoint repair, F-038/F-081 record P0-2 provider reconciliation, and F-082–F-087 record P0-3 actual principal, penalty/default thresholds, snapshot and semantic status rules.






