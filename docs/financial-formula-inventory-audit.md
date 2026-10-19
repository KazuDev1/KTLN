# KLTN — Financial Formula Inventory Audit

## Phạm vi và trạng thái thực hiện

Đây là audit **read-only** toàn bộ công thức tài chính trong Backend, Mobile, Fineract, config và schema.

- Không sửa code.
- Không sửa database/config.
- Không migration/refactor/commit.
- Không chạy test vì yêu cầu audit read-only.
- Worktree đã dirty từ trước; audit này không tạo thêm thay đổi.

## Snapshot hiện tại

| Nguồn | Kết quả |
|---|---|
| `FINERACT_PROVIDER` | `fineract` |
| Fineract auth | Basic auth, tenant `default` |
| `FINERACT_OVERDUE_CHARGE_ID` | Đang trống |
| Fineract `GET /charges` | `[]` |
| Fineract product P2P | VND, 12 kỳ, 1.2%/tháng, annual 14.4%, declining balance |
| Mongo users | 2 |
| Mongo loans | 7 |
| Investments | 7 |
| Contracts | 12 |
| Payments/repayments | 0 |
| Financial movements | 14 |
| Overdue ledger | 1 |
| Refund batches/items | 1/1 |
| System settings | 2, chỉ có `disbursement` và `loan-risk` |
| Overdue policy versions | 0 |

Loan demo overdue hiện tại là Fineract loan `7`, principal `10,000,000`, còn principal `10,000,000`, Fineract charge chưa được cấu hình.

---

# A. Loan principal, rate và repayment schedule

| # | Công thức / ý nghĩa | Source of truth, file/function | Config | Status |
|---:|---|---|---|---|
| 1 | `principal = loan.amount = requestedAmount`; đơn vị VND nguyên. Đây là gross principal. | BE: [`loan.service.ts:477`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:477), `buildFineractScheduleInput` | S/F | **VERIFIED** |
| 2 | `annualRate = requestedRatePerPeriod × 12`; 1.2%/tháng → 14.4%/năm. | BE: [`loan.service.ts:616`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:616) | F/S | **VERIFIED** |
| 3 | `numberOfRepayments = termMonths / repaymentEvery`; lịch tháng, day-count do Fineract product quyết định. | Fineract product, BE [`loan.service.ts:314`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:314) | F | **VERIFIED** |
| 4 | `interest_t = openingPrincipal_t × ratePerPeriod / 100`; Fineract sinh schedule declining-balance. | Fineract repayment schedule, BE [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701) | F | **VERIFIED** |
| 5 | `PMT = P × r × (1+r)^n / ((1+r)^n−1)`; dùng để tính installment annuity. | BE [`reducing-balance.service.ts:16`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/reducing-balance.service.ts:16) | H/F | **VERIFIED** |
| 6 | `principal_t = installment_t − interest_t`; `total_t = principal + interest + fee + penalty`; kỳ cuối nhận residual. | Fineract schedule, BE [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701) | F | **VERIFIED** |
| 7 | `totalInterest = Σ interest`; `totalRepayment = max(providerExpected, principal + interest + fees)`. | BE [`loan.service.ts:197`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:197) | F/S | **VERIFIED** |
| 8 | Foreclosure/payoff: `amount = principalOutstanding + accruedInterest + fees + penalties`. | Fineract foreclosure template, BE [`loan.service.ts:4918`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4918) | F | **VERIFIED** |

---

# B. Investment, funding và reservation

| # | Công thức / ý nghĩa | Source of truth | Config | Status |
|---:|---|---|---|---|
| 9 | Investment hợp lệ: `100,000 ≤ amount ≤ 2,000,000,000`, bội số `100,000`, VND nguyên. | [`investment.policy.ts:4`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.policy.ts:4) | H | **VERIFIED** |
| 10 | `fundingExpiresAt = fundingStartedAt + fundingDurationDays × 24h`; `remainingFunding = max(0, loanAmount − fundedAmount)`. | [`loan.service.ts:244`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:244) | A/S/H | **VERIFIED** |
| 11 | `effectiveRemaining = max(0, principal − fundedAmount − reservedFundingAmount)`. | [`investment.service.ts:713`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:713) | S | **VERIFIED** |
| 12 | Mobile max investment: `min(remainingLoan, walletBalance)`, sau đó floor theo unit step. Backend còn kiểm tra provider balance/capacity riêng. | [`invest-amount.tsx:112`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-amount.tsx:112), [`investment.service.ts:467`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:467) | H/P | **SUSPECT** |
| 13 | Reservation CAS: `fundedMinor + reservedMinor + requestedMinor ≤ principalMinor`; cập nhật atomically. | [`investment.service.ts:713`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:713) | S | **VERIFIED** |
| 14 | Funding progress: `round(fundedAmount / loanAmount × 100)`. Logic này xuất hiện ở nhiều layer. | [`invest-amount.tsx:149`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-amount.tsx:149) | H | **DUPLICATED** |
| 15 | Sau investment: nếu `newFunded === loanAmount` → `FUNDED`, ngược lại → `FUNDING`. | [`investment.service.ts:1400`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:1400) | S | **VERIFIED** |
| 16 | Provider movement: `fromBalance -= amount`, `toBalance += amount`; provider savings account là nguồn số dư. | [`financial-movement.service.ts:40`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/financial-movement/financial-movement.service.ts:40) | P | **VERIFIED** |

---

# C. Platform fee và giải ngân

| # | Công thức / ý nghĩa | Source of truth | Config | Status |
|---:|---|---|---|---|
| 17 | `rawFee = round(principal × percentageRate) + fixedFee`. | [`platform-fee-policy.ts:139`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-policy.ts:139) | A/H/S | **VERIFIED** |
| 18 | `fee = max(minFee, min(maxFee, rawFee))`; yêu cầu `fee < principal`. | [`platform-fee-policy.ts:139`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-policy.ts:139) | A/S | **VERIFIED** |
| 19 | `netDisbursement = grossPrincipal − platformFee`. | [`platform-fee-policy.ts:180`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-policy.ts:180) | S | **VERIFIED** |
| 20 | Fineract disbursement dùng `transactionAmount = loan.amount`, tức gross principal. | [`loan.service.ts:3668`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:3668) | F/S | **VERIFIED** |
| 21 | Settlement split: borrower nhận `gross − fee`; platform revenue nhận `fee`. | [`platform-fee-settlement.service.ts:21`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-settlement.service.ts:21) | A/S/P | **VERIFIED** |
| 22 | Platform revenue movement amount = accepted platform fee snapshot. | [`platform-fee-settlement.service.ts:70`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/platform-fee-settlement.service.ts:70) | S/P | **VERIFIED** |
| 23 | Backend có gửi `exactFeeCharge` vào Fineract qua `FINERACT_PLATFORM_FEE_CHARGE_ID`; nhưng loan demo Fineract hiện `feeChargesCharged = 0`. | [`loan.service.ts:381`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:381) | E/F | **SUSPECT** |

Default fee với loan 10M:

```text
0.7% × 10,000,000 = 70,000
fixed fee = 50,000
platform fee = 120,000
net borrower disbursement = 9,880,000
loan principal vẫn = 10,000,000
```

---

# D. Repayment và payoff

| # | Công thức / ý nghĩa | Source of truth | Config | Status |
|---:|---|---|---|---|
| 24 | Component dues lấy riêng `principalDue`, `interestDue`, `feeDue`, `penaltyDue` từ Fineract schedule. | [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701) | F | **VERIFIED** |
| 25 | `totalDue = max(sum(componentDue), providerReportedTotal)`. | [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701) | F | **VERIFIED** |
| 26 | `remaining = max(0, due − paid)`; loan đóng thì remaining về 0. | [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701) | F | **VERIFIED** |
| 27 | Allocation order: `penalty → fees → interest → principal`. | [`development-adapters.service.ts:745`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/integrations/development-adapters.service.ts:745), Fineract strategy | F/P | **VERIFIED** |
| 28 | Loan principal outstanding lấy từ `provider.summary.principalOutstanding`. | [`loan.service.ts:5015`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:5015) | F | **VERIFIED** |
| 29 | Normal interest outstanding lấy từ Fineract summary/schedule còn lại. | [`loan.service.ts:5015`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:5015) | F | **VERIFIED** |
| 30 | Installment payment chính xác = `nextInstallment.remainingTotal`; sai kỳ bị reject. | [`loan.service.ts:4900`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4900) | F | **VERIFIED** |
| 31 | Fineract dùng VND nguyên; normalizer `Math.round`; legacy/mobile còn dùng số thập phân 2 chữ số. | [`loan.service.ts:4701`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4701) | F/H | **SUSPECT** |

---

# E. Overdue, penalty và default

| # | Công thức / ý nghĩa | Source of truth | Config | Status |
|---:|---|---|---|---|
| 32 | `overdueDays = max(0, floor((utcDay(asOf) − utcDay(dueDate))/DAY) − graceDays)`. | [`overdue-calculator.ts:54`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:54) | A/S | **VERIFIED** |
| 33 | `principalRemaining = max(0, principalDue − principalPaid)`; tương tự interest; `base = principalRemaining + interestRemaining`. | [`overdue-calculator.ts:90`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:90) | F/S | **VERIFIED** |
| 34 | `overduePrincipalRate = min(inTermRate × multiplier, inTermRate × legalMaxMultiplier)`; late-interest rate cũng bị legal cap. | [`overdue-calculator.ts:106`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:106) | A/legal/S | **VERIFIED** |
| 35 | `rawPrincipal = previous + principalRemaining × annualRate × days / 365`; `rawLate = previous + interestRemaining × lateRate × days / 365`; accrued = floor tổng. | [`overdue-calculator.ts:120`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:120) | A/S | **VERIFIED** |
| 36 | `configuredCap = floor(originalBase × maxPercent / 100)`; final accrual bị chặn bởi configured cap và legal cap. | [`overdue-calculator.ts:148`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-calculator.ts:148) | A/legal/S | **VERIFIED** |
| 37 | Tier: 1–5 `OVERDUE`, 6–30 `DELINQUENT`, 31–60 `SERIOUS`, 61–90 `CRITICAL`, 91+ `DEFAULTED`. | [`overdue-policy.types.ts:21`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/system-settings/overdue-policy.types.ts:21) | A/S | **VERIFIED** |
| 38 | Nếu Fineract đã có penalty thì local reconcile; nếu chưa có thì post charge bằng external idempotency key. | [`overdue-servicing.service.ts:220`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:220) | E/F/P | **VERIFIED** |
| 39 | Khi daily ledger đã tồn tại, code đặt `newAccrualDelta = 0`; `$setOnInsert` không cập nhật accrued amount. | [`overdue-servicing.service.ts:163`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:163) | H | **WRONG** |
| 40 | Payoff total = `principal + interest + fees + penalties`, kiểm tra khớp với Fineract quote. | [`loan.service.ts:4918`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4918) | F | **VERIFIED** |
| 41 | `overdueInterest = min(providerInterest, unpaidScheduledInterestDue <= now)`; `accruedInterest = interestPortion − overdueInterest`. Cutoff dùng `now`, không luôn dùng transaction date. | [`loan.service.ts:5005`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:5005) | F/H | **SUSPECT** |
| 42 | Không tìm thấy công thức early-settlement fee riêng. | Không có branch/formula tương ứng | — | **UNKNOWN** |
| 43 | Không có branch matured payoff riêng; payoff hiện dùng foreclosure chung. | [`loan.service.ts:4918`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:4918) | F | **UNKNOWN** |
| 44 | Không có debt snapshot/freeze riêng tại thời điểm DEFAULTED. | [`loan.service.ts:3435`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/loan.service.ts:3435) | — | **UNKNOWN** |
| 45 | Local giữ `repaymentStatus=DEFAULTED` nhưng provider vẫn có thể tiếp tục accrual; chưa có freeze servicing. | [`overdue-servicing.service.ts:194`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/overdue-servicing.service.ts:194) | S/P | **SUSPECT** |

## Bằng chứng lỗi penalty hiện tại

Với loan demo:

```text
principalRemaining = 779,754
interestRemaining  = 120,000
overdueDays        = 3
overdue multiplier  = 1.5
late interest      = 10%
```

Công thức kỳ vọng:

```text
principal penalty ≈ 1,384 VND
late interest     ≈    99 VND
total             ≈ 1,482 VND
```

Nhưng row `overdue_ledger` hiện tại:

```text
accruedAmount = 0
accruedDelta  = 0
collectionStatus = PROJECTED
```

Đây là lỗi logic same-day checkpoint, không phải lỗi công thức lãi suất.

---

# F. Investor return và allocation

| # | Công thức / ý nghĩa | Source of truth | Config | Status |
|---:|---|---|---|---|
| 46 | `investorPrincipalShare = totalPrincipalPaid × investmentAmount / totalCommitted`; sau đó largest remainder và cap. | [`investor-repayment-allocation.service.ts:107`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:107) | P/S | **VERIFIED** |
| 47 | `investorInterestShare = totalInterestPaid × investmentAmount / totalCommitted`. | [`investor-repayment-allocation.service.ts:107`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:107) | P/S | **VERIFIED** |
| 48 | Mỗi share ban đầu `floor(total × amount / denominator)`; phần dư +1 theo remainder lớn nhất, tie theo investment id. | [`investor-repayment-allocation.service.ts:270`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:270) | H | **VERIFIED** |
| 49 | Cap principal share: `≤ investedAmount − principalReturned`; overflow được phân bổ lại. | [`investor-repayment-allocation.service.ts:300`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:300) | S | **VERIFIED** |
| 50 | Movement settlement → investor; cập nhật `principalReturned`, `interestReceived`, `totalReceived`. | [`investor-repayment-allocation.service.ts:343`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:343) | P | **VERIFIED** |
| 51 | Investor return hiện đặt `feeAmount=0`, `penaltyAmount=0`; không có policy chia penalty/fee cho investor. | [`investor-repayment-allocation.service.ts:343`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:343) | — | **UNKNOWN** |
| 52 | Mobile dùng đồng thời simple-interest, annuity và straight-line; backend `expectedInterest` còn pro-rata theo principal. Đây là display formula, không phải provider settlement. | [`invest-amount.tsx:112`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-amount.tsx:112), [`investment.service.ts:303`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/investment/investment.service.ts:303) | H | **WRONG** |

Các màn hình Mobile còn lặp công thức tại:

- [`invest-preview.tsx:65`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-preview.tsx:65)
- [`invest-confirmation.tsx:80`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-confirmation.tsx:80)
- [`invest-contract-screen.tsx:60`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/invest-contract-screen.tsx:60)
- [`investment-marketplace-screen.tsx:49`](G:/Workspace/Study/HK1_2026_2027/KLTN/mobile/src/features/investor/investment-marketplace-screen.tsx:49)

---

# G. Refund, exposure, contract và auto-invest

| # | Công thức / ý nghĩa | Source of truth | Config | Status |
|---:|---|---|---|---|
| 53 | `refundAmount = investment.amount − investment.refundedAmount`; chuyển settlement → investor; full amount mới thành `REFUNDED`. | [`funding-lifecycle.service.ts:371`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/funding-lifecycle.service.ts:371) | P/S | **VERIFIED** |
| 54 | Loan refund batch tổng = `Σ refundItem.amount`; một batch cho mỗi loan/reason. | [`funding-lifecycle.service.ts:371`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/funding-lifecycle.service.ts:371) | S | **VERIFIED** |
| 55 | Idempotency dựa trên external reference; movement retry an toàn; provider balance là nguồn số dư. | [`funding-lifecycle.service.ts:483`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/funding-lifecycle.service.ts:483) | P | **VERIFIED** |
| 56 | `usedExposure = outstandingExposure + reservedExposure`; `available = hasDefaulted ? 0 : max(0, totalLimit − usedExposure)`. | [`borrowing-capacity.service.ts:50`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/borrowing-capacity.service.ts:50) | A/P | **VERIFIED** |
| 57 | `reservedExposure = Σ active reservations`; reservation được kiểm tra atomically. | [`borrowing-capacity.service.ts:186`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/loan/borrowing-capacity.service.ts:186) | S | **VERIFIED** |
| 58 | Contract snapshot lưu amount, annual rate, gross/net disbursement, platform fee, total interest/repayment và schedule rows. | [`contract.service.ts:1990`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/contract/contract.service.ts:1990) | S | **VERIFIED** |
| 59 | Auto-invest: `nextActivePrincipal=max(0, activePrincipal−principalReturned)`; `remainingCapacity=max(0,totalBudget−nextActivePrincipal−reserved)`; reinvestable return = principal + interest nếu bật. | [`investor-repayment-allocation.service.ts:30`](G:/Workspace/Study/HK1_2026_2027/KLTN/backend/src/modules/payment/investor-repayment-allocation.service.ts:30) | A/S | **VERIFIED** |

---

# H. Source-of-truth matrix

| Dữ liệu | Nguồn hiện tại |
|---|---|
| Principal trước disbursement | Mongo loan snapshot |
| Principal sau disbursement | Fineract `principalOutstanding` |
| Interest rate | Fineract product + accepted Mongo snapshot |
| Scheduled installment | Fineract repayment schedule |
| Accrued/payoff interest | Fineract foreclosure quote |
| Overdue penalty trước khi post provider | Backend `OverdueCalculator` + local ledger |
| Penalty sau khi post provider | Fineract charge/transaction |
| Platform fee | Backend `PlatformFeePolicyService` + accepted snapshot |
| Net borrower disbursement | `PlatformFeeSettlementService` + financial movement |
| Investor return | Fineract repayment breakdown + allocation service |
| Refund | `FundingLifecycleService` + RefundBatch/RefundItem + FinancialMovement |
| Borrower exposure | Fineract outstanding principal + Mongo reservations |
| Mobile expected return | Chỉ display, không phải source of truth |

## Configuration audit

| Công thức | Có cấu hình? | Hiện trạng |
|---|---:|---|
| Interest rate, repayment frequency, day-count | Có | Fineract loan product |
| Funding duration | Có | System setting `funding`, default 30 ngày; DB hiện chưa có record nên đang fallback |
| Platform fee | Có | System setting `platform-fee-policy`; nếu thiếu dùng default code |
| Overdue multiplier/cap/tier | Có | Admin overdue policy; DB hiện chưa có version nên dùng default |
| Legal caps | Không admin | Hardcoded trong `legal-lending-policy.service.ts` |
| Fineract overdue charge | Env | `FINERACT_OVERDUE_CHARGE_ID` đang trống |
| Investment min/max/multiple | Không | Hardcoded tại `investment.policy.ts` |
| Credit exposure | Có một phần | System settings + live Fineract outstanding |
| Mobile forecast formulas | Không | Hardcoded ở nhiều màn hình |

## Duplicate/conflict findings

1. **Fineract là schedule owner**, nhưng vẫn tồn tại PMT/reducing-balance ở backend development adapter và nhiều công thức riêng ở Mobile.
2. **Platform fee được settlement ở Backend**, đồng thời có đường gửi charge vào Fineract. Loan demo Fineract chưa ghi nhận charge (`feeChargesCharged=0`).
3. **Overdue penalty có local ledger và provider path**, nhưng chưa cấu hình `FINERACT_OVERDUE_CHARGE_ID`.
4. **Same-day overdue ledger sai delta**, làm current row giữ `0` dù công thức phải ra khoảng `1,482 VND`.
5. **Payoff split dùng `now` làm cutoff**, có thể khác transaction date được yêu cầu.
6. **Default chỉ là `repaymentStatus`**, không có `Loan.status=DEFAULTED`, debt snapshot hoặc freeze accrual riêng.
7. **Investor penalty/fee allocation chưa có business formula**; hiện investor payment ghi fee/penalty bằng 0.
8. **System settings overdue/platform-fee/funding chưa persist**, nên default code được dùng âm thầm.
9. Documentation [`04-repayment-and-investor-return-flow.md`](G:/Workspace/Study/HK1_2026_2027/KLTN/docs/flows/04-repayment-and-investor-return-flow.md) còn ghi early payoff ngoài scope, trong khi code đã có `FULL_PAYOFF`.

---

# Mẫu tính toán loan 10,000,000 VND

Thông số:

```text
Principal: 10,000,000
Rate: 1.2%/tháng = 14.4%/năm
Term: 12 tháng
```

Kết quả:

```text
PMT lý thuyết: khoảng 899,754.33 VND
Fineract total interest: 797,053 VND
Fineract total repayment: 10,797,053 VND
Kỳ 1: principal 779,754 + interest 120,000 = 899,754
Kỳ cuối: 899,759
Platform fee: 120,000
Net borrower disbursement: 9,880,000
Debt principal: vẫn 10,000,000
```

Fineract foreclosure template ngày 29/09/2026:

```text
principal: 10,000,000
interest:     131,064
fees:               0
penalties:          0
payoff total: 10,131,064
```

---

# P0/P1 findings

## P0

1. **Overdue same-day ledger sai**
   - Expected khoảng `1,482 VND`.
   - Current ledger ghi `accruedAmount=0`, `accruedDelta=0`.
   - Root cause: existing daily row không được update lại.

2. **Platform fee reconciliation chưa chắc chắn**
   - Backend có fee snapshot và movement.
   - Fineract loan demo lại báo `feeChargesCharged=0`.
   - Có nguy cơ local và provider không cùng một số liệu fee.

## P1

1. Rounding VND nguyên ở Fineract khác rounding 2 decimal ở legacy/mobile.
2. Mobile hiển thị nhiều công thức lợi nhuận khác nhau.
3. Penalty/fee chưa có quy tắc phân bổ cho investor.
4. Không có debt snapshot/freeze rõ ràng tại DEFAULTED.
5. Payoff cutoff dùng `now` thay vì luôn dùng transaction date.
6. Overdue/platform-fee/funding policy chưa có persisted system-setting record.
7. Fineract overdue charge chưa được cấu hình.

---

# FORMULA SUMMARY

```text
Total formulas found: 59
VERIFIED: 47
SUSPECT: 5
WRONG: 2
DUPLICATED: 1
UNKNOWN: 4
```

## Khuyến nghị single source of truth

- Fineract: principal outstanding, repayment schedule, interest, payoff quote, provider allocation.
- Backend: policy snapshot, platform fee, overdue policy, refund orchestration, investor allocation, exposure.
- Mongo: immutable snapshots, audit state, idempotency state.
- Mobile: chỉ render dữ liệu từ API; không tự tính lại financial truth.
- Tất cả formula tiền nên chuẩn hóa về VND integer và một cơ chế rounding duy nhất.
