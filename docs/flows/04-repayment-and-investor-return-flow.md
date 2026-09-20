# Repayment and investor return flow

File này mô tả hai flow nối tiếp nhau: borrower trả đủ số còn lại của kỳ kế tiếp, sau đó phần principal + interest thực nhận được phân bổ và chuyển tới từng investor.

## 1. Mục tiêu nghiệp vụ

Sau khi Loan `ACTIVE` (hoặc `OVERDUE`), borrower xem official schedule từ Fineract, chọn đúng kỳ kế tiếp, xác thực PIN/Smart OTP và thanh toán toàn bộ `remainingTotal` của kỳ đó. Backend debit borrower savings → settlement, ghi repayment vào Fineract, lưu Payment breakdown, đồng bộ servicing và phân bổ principal/interest cho các investment. Partial repayment và early payoff chưa thuộc scope hiện tại.

## 2. Actors

- Borrower trên `BorrowerLoanDetailScreen`, `RepaymentScheduleScreen`, `MakePaymentScreen`.
- `PaymentController`/`PaymentService` tiếp nhận và điều phối repayment.
- `LoanService` đọc official schedule, thực hiện Fineract repayment và servicing sync.
- Fineract loan/savings APIs là nguồn schedule, transaction và account balance.
- `FinancialMovementService` chuyển borrower savings → settlement và settlement → investor savings.
- `InvestorRepaymentAllocationService` tính allocation, tạo investor return payments và cập nhật investments.
- Staff/Admin retry/reconcile investor returns khi allocation lỗi hoặc provider outcome chưa rõ.

## 3. Preconditions

- Borrower sở hữu Loan và Loan status là `ACTIVE` hoặc `OVERDUE` (schedule cũng cho phép đọc `REPAID`/`SETTLED` để xem lịch cuối).
- Loan có `fineractLoanId`; Fineract trả repayment schedule có periods.
- Borrower có default savings account active/currency phù hợp và đủ balance.
- Request chứa loan id hợp lệ, installment number ≥ 1, transaction PIN 6 số, Smart OTP 6 số và idempotency key đúng format.
- Chỉ installment `nextInstallment` được thanh toán; amount do server lấy từ schedule, không nhận amount từ client.

## 4. End-to-end flow

1. Mobile loan detail mở lịch chính thức bằng `GET /api/v1/borrower/loans/:id/repayment-schedule`.
2. `LoanService.getOfficialRepaymentSchedule()` gọi `FineractService.getLoan(fineractLoanId)`, lấy `repaymentSchedule.periods`, bỏ period 0 và normalize due/paid/remaining.
3. Schedule chọn installment đầu tiên có `remainingTotal > 0` làm `nextInstallment`. Kỳ đó có status `DUE` hoặc `OVERDUE`; các kỳ còn lại là `PENDING`/`PAID` theo due date và paid amount.
4. Mobile `MakePaymentScreen` hiển thị principal/interest/fee/penalty còn lại, due date và amount `remainingTotal`, yêu cầu PIN + Smart OTP. Mobile sinh/cố định UUID idempotency key theo `loanId:installmentNumber` trong lúc retry.
5. Mobile POST `/api/v1/payments/repayments` với loan id, installment number, PIN, OTP, key. `PaymentService.requestRepayment()` trước hết tìm `clientIdempotencyKey` để retry response loss an toàn; nếu mới, đọc lại official schedule và verify số tiền kỳ kế tiếp.
6. `LoanService.repayFineractLoan()` tạo/reuse `Payment(type=REPAYMENT,status=PROCESSING)`, chuyển borrower default savings → settlement bằng movement `borrower-repayment:{loan.id}:{scopedRepaymentKey}`.
7. Sau transfer completed, service query Fineract transactions theo scoped external id `repay:{sha256(...)}`. Nếu chưa có transaction, gọi Fineract repayment command; sau đó đọc lại transaction và yêu cầu breakdown principal/interest/fee/penalty hợp lệ.
8. Payment thành `COMPLETED`, lưu `fineractRepaymentTransactionId`, component amounts, completedAt và allocation `PENDING`; `syncLoanServicing()` lấy core status/outstanding và cập nhật Loan `ACTIVE`, `OVERDUE`, `REPAID` hoặc `SETTLED`.
9. `PaymentService` gọi `InvestorRepaymentAllocationService.allocateForRepayment()`.
10. Service lấy investment `CONFIRMED`/`ACTIVE`, tính tỷ lệ theo amount, áp principal capacity còn lại, tạo/reuse từng `INVESTOR_RETURN` payment và movement settlement → investor savings.
11. Sau movement completed, transaction cập nhật investor `principalReturned`, `interestReceived`, `totalReceived`; return payment thành `COMPLETED`/allocation `COMPLETED`. Khi toàn bộ payout rows complete, repayment allocation thành `COMPLETED`.
12. Nếu Loan đã `REPAID`/`SETTLED` và một investor đã nhận đủ invested principal, Investment chuyển `COMPLETED`. Portfolio Mobile đọc các Payment return completed để hiển thị history/tổng nhận.

## 5. Mobile/Admin flow

### Mobile borrower

- `mobile/src/features/finance/components/borrower-loan-detail-screen.tsx`: CTA mở lịch trả nợ khi loan active.
- `repayment-schedule-screen.tsx`: gọi `financeApi.officialSchedule()`, hiển thị tổng gốc/lãi/phí/phạt/còn phải trả và từng kỳ; CTA “Thanh toán kỳ này”.
- `make-payment-screen.tsx`: không cho chọn kỳ khác hoặc nhập amount; hiển thị amount server-derived, nhận PIN/Smart OTP và POST repayment.
- `finance.api.ts`: `officialSchedule`, `requestRepayment`, `payments` và types official schedule/payment.

### Mobile investor

- `portfolio-screen.tsx`/`investment-detail-screen.tsx`: gọi `/investor/investments`, hiển thị principal returned, interest received, total received, outstanding và repayment rows.
- `investment-detail-screen.tsx` cho xem từng return với borrower repayment id, Fineract transaction id, principal/interest/fee/penalty/total.

### Admin

- `admin-portal/src/features/oversight/components/payments-page.tsx` lọc repayment/investor return, hiển thị allocation status.
- `retry-investor-return` mở modal reason và retry một payout payment.
- `reconcile-investor-returns` mở modal reason và chạy lại allocation cho repayment.
- API client gửi body `{reason: reason.trim()}`; backend action audit yêu cầu min 5 chars.

## 6. Backend execution path

### Official schedule vs preview

- Preview trước khi vay: `POST /borrower/loans/repayment-preview` → `LoanService.calculateRepaymentPreview()` → Fineract `calculateLoanSchedule()`. Nó chỉ là stateless estimate và được fingerprint.
- Official schedule sau disbursement: `GET /borrower/loans/:id/repayment-schedule` → `LoanService.getOfficialRepaymentSchedule()` → `FineractService.getLoan()` với `repaymentSchedule`. Nó đọc periods đã paid, due date và charges thực tế của core; Mobile repayment chỉ dùng schedule này.

### Borrower repayment

- `PaymentController.repay()` → `PaymentService.requestRepayment()`.
- Existing client key: kiểm tra metadata conflict; Payment completed thì gọi allocation lại, chưa completed thì verify credentials rồi reuse amount đã lưu.
- New key: `getRepaymentAmountForInstallment()` bắt buộc requested installment đúng `nextInstallment` và amount đúng `remainingTotal`.
- `LoanService.repayFineractLoan()` điều phối movement, Fineract repayment, breakdown recovery, Payment save và servicing sync.

### Investor allocation

- `InvestorRepaymentAllocationService.allocateForRepayment()` đọc breakdown từ Payment, investments eligible, allocation capacity và payout rows.
- `allocateByLargestRemainder()` phân bổ từng component theo `investment.amount / totalInvestment` trên số nguyên VND; remainder cấp lần lượt theo remainder lớn hơn, tie-break bằng investment id.
- `limitPrincipalShares()` bảo đảm principal payout cho một investment không vượt `amount - principalReturned`; overflow được dồn vào investor còn capacity.
- `settleInvestorReturn()` dùng movement/payment idempotency theo Fineract repayment transaction + investment, sau đó cập nhật investment/payment trong Mongo transaction.

## 7. Database changes

| Collection/schema | Field/record tham gia |
|---|---|
| `loans` | `status`, `fineractLoanId`, `outstandingPrincipal`, servicing dates/status. |
| `payments` | Borrower `REPAYMENT` amount, installment, breakdown, movement/Fineract refs, idempotency keys, status; one `INVESTOR_RETURN` per repayment/investment. |
| `financial_movements` | `BORROWER_REPAYMENT` borrower→settlement and `INVESTOR_RETURN` settlement→investor, provider refs/status. |
| `investments` | `principalReturned`, `interestReceived`, `totalReceived`, `status=COMPLETED` when principal fully returned at loan end. |
| `borrower_profiles` | Debt group recalculated by servicing sync. |
| `audit_logs` | Staff retry/reconcile and any repayment/allocation audit emitted by services/controllers. |

Important Payment fields: `principalAmount`, `interestAmount`, `feeAmount`, `penaltyAmount`, `amount`, `installmentNumber`, `fineractRepaymentTransactionId`, `financialMovementId`, `borrowerRepaymentId`, `investmentId`, `idempotencyKey`, `clientIdempotencyKey`, `allocationStatus`, `allocationCompletedAt`.

## 8. External integrations

- Fineract `getLoan(...associations=repaymentSchedule)` is official schedule source.
- Fineract savings `accounttransfers` debits borrower and credits settlement; same API later credits each investor.
- Fineract loan repayment command is `POST /loans/{id}/transactions?command=repayment` with scoped external id.
- Fineract transaction listing is used to recover a command that may have committed before HTTP timeout.

## 9. Money movement

### Borrower repayment

```text
Borrower default savings account
    -- FinancialMovement type BORROWER_REPAYMENT
    -- key borrower-repayment:{loan.id}:{scopedRepaymentKey}
    --> System Settlement/Custody savings account
```

The transfer amount is the official next installment `remainingTotal`; provider/Fineract loan repayment then applies the component breakdown.

### Investor return

```text
System Settlement/Custody savings account
    -- FinancialMovement type INVESTOR_RETURN
    -- key repayment:{fineractTransactionId}:investment:{investment.id}
    --> Investor source/default savings account
```

Each return amount is `payoutPrincipal + payoutInterest`. Return Payment stores provider reference and source/destination account ids.

## 10. Status transitions

| Before | Action | After | Source |
|---|---|---|---|
| `ACTIVE`/`OVERDUE` | Read Fineract schedule | no Loan change; next period marked `DUE`/`OVERDUE` | `normalizeOfficialRepaymentSchedule()` |
| active/overdue | Create repayment intent | Payment `PROCESSING`; movement `PENDING` | `repayFineractLoan()` |
| processing | Borrower savings transfer known complete | movement `COMPLETED`; continue core repayment | `FinancialMovementService.execute()` |
| processing | Fineract repayment + valid breakdown | Payment `COMPLETED`, allocation `PENDING` | `repayFineractLoan()` |
| Payment completed | Fineract core status active/overdue | Loan `ACTIVE`/`OVERDUE` | `syncLoanServicing()` |
| Payment completed | Core obligations met | Loan `REPAID` | `syncLoanServicing()` |
| Payment completed | Core closed generic | Loan `SETTLED` | `syncLoanServicing()` |
| allocation pending | Return transfer succeeds | Investor return Payment `COMPLETED`, investment totals increased | `settleInvestorReturn()` |
| all return rows completed | Allocation finished | repayment `allocationStatus=COMPLETED` | `allocateForRepayment()` |
| loan repaid/settled + principal returned | End of investment | Investment `COMPLETED` | `settleInvestorReturn()` |

## 11. Idempotency & concurrency

- Client key is globally unique in `Payment.clientIdempotencyKey`; server creates scoped key from borrower, loan, amount and client key so Fineract external ids cannot collide across loans/users.
- Existing Payment is checked before Smart OTP verification, allowing a lost response retry without reusing OTP for a new debit; metadata mismatch returns `IDEMPOTENCY_CONFLICT`.
- `Payment.idempotencyKey`/`externalReference` unique paths recover records created before scoped keys.
- Repayment movement key and Fineract external id are deterministic. Provider transfer/loan transaction is queried before creating a new command.
- Return payment/movement key includes source repayment transaction and investment, so re-running allocation cannot credit the same investment twice.
- Allocation reads current `principalReturned` and rechecks capacity in transaction before marking payment completed.

## 12. Error handling / retry / reconciliation

- Schedule unavailable, loan not active/provisioned, wrong installment or wrong server-derived amount stops before money movement.
- Savings transfer failure marks repayment Payment `FAILED`; if the transfer outcome is unknown, Payment stays `PROCESSING` with allocation `RECONCILIATION_REQUIRED` rather than guessing.
- If borrower debit succeeded but Fineract repayment cannot be found, service queries core again. If still unavailable, it attempts settlement→borrower compensation using `borrower-repayment-refund:{loanId}:{idempotencyKey}`; uncertain compensation remains reconciliation-required.
- A provider timeout after repayment commit is recovered by `findRepaymentTransaction()` and breakdown extraction. Missing/inconsistent breakdown sets `allocationStatus=RECONCILIATION_REQUIRED`.
- Allocation marks individual investor return `FAILED` or `PROCESSING` based on movement state; aggregate repayment status becomes `FAILED`, `PARTIAL` or `RECONCILIATION_REQUIRED`.
- Staff `POST /staff/payments/:paymentId/retry-investor-return` retries one payout; `POST /staff/payments/:repaymentId/reconcile-investor-returns` reruns all allocation. Both require reason and audit.
- No partial repayment or early payoff branch exists in the current request DTO/service path.

## 13. Security

- Borrower repayment requires JWT borrower role, approved eKYC guard, rate limit, transaction PIN and Smart OTP.
- Ownership is checked by `{borrowerId, loanId}` and source account comes from backend banking mapping, not an arbitrary client balance.
- Fineract schedule and amount are server authoritative; client cannot choose an amount or non-next installment.
- Idempotency conflict checks prevent replaying a key with different loan/amount/installment.
- Staff retry/reconcile requires staff role/permission, rate limit, 5–500 character reason and financial audit log.

## 14. API endpoints

| Method | Endpoint | Actor | Purpose | Service |
|---|---|---|---|---|
| GET | `/api/v1/borrower/loans/:id/repayment-schedule` | Borrower | Official Fineract schedule | `LoanService.getOfficialRepaymentSchedule()` |
| POST | `/api/v1/payments/repayments` | Borrower | Full next-installment repayment | `PaymentService.requestRepayment()` |
| GET | `/api/v1/payments` | Borrower | Payment/movement history | `PaymentService.listForUser()` |
| GET | `/api/v1/investor/investments` | Investor | Portfolio/return history | `InvestmentService.listMine()` |
| POST | `/api/v1/staff/payments/:paymentId/retry-investor-return` | Staff | Retry one investor payout | `PaymentService.retryInvestorReturn()` |
| POST | `/api/v1/staff/payments/:repaymentId/reconcile-investor-returns` | Staff | Re-run repayment allocation | `PaymentService.reconcileRepayment()` |
| GET | `/api/v1/staff/payments` | Staff | Payment/allocation oversight | `PaymentService.listForStaff()` |

## 15. Important source files

- `backend/src/modules/payment/payment.controller.ts`, `payment.service.ts` — borrower request, Payment idempotency and security order.
- `backend/src/modules/payment/dto/create-repayment.dto.ts` — no client amount; installment/PIN/OTP/key only.
- `backend/src/modules/loan/loan.service.ts` — official schedule normalization, repayment, Fineract transaction recovery, servicing sync.
- `backend/src/modules/payment/investor-repayment-allocation.service.ts` — largest-remainder allocation, principal guard, return settlement/retry.
- `backend/src/modules/payment/schemas/payment.schema.ts` — repayment/return records.
- `backend/src/modules/financial-movement/financial-movement.service.ts` and schema — custody movements/idempotency.
- `backend/src/modules/payment/payment-staff.controller.ts` — retry/reconcile endpoints and reason audit.
- `mobile/src/features/finance/components/repayment-schedule-screen.tsx`, `make-payment-screen.tsx` — borrower UI.
- `mobile/src/features/investor/components/investment-detail-screen.tsx` — investor return history UI.

## 16. Mermaid flowchart

```mermaid
flowchart TD
  A[Loan ACTIVE/OVERDUE] --> B[GET official schedule from Fineract]
  B --> C[Next installment + remainingTotal]
  C --> D[Borrower PIN + Smart OTP]
  D --> E[POST repayments with idempotency key]
  E --> F[Borrower savings -> settlement]
  F --> G[Fineract repayment transaction]
  G --> H[Payment COMPLETED + breakdown]
  H --> I[Servicing sync ACTIVE/OVERDUE/REPAID/SETTLED]
  H --> J[Allocate principal + interest]
  J --> K[Settlement -> each investor savings]
  K --> L[INVESTOR_RETURN payments + investment totals]
  L --> M[Allocation COMPLETED; investments COMPLETED when principal returned]
  F -->|unknown| N[Reconciliation/compensation]
  K -->|failed/pending| O[Staff retry/reconcile]
```

## 17. Mermaid sequence diagram

```mermaid
sequenceDiagram
  actor B as Borrower
  participant M as Mobile
  participant P as PaymentService
  participant F as Fineract
  participant MV as Movements
  participant A as AllocationService
  actor I as Investor

  M->>P: GET schedule
  P->>F: getLoan(associations=repaymentSchedule)
  F-->>P: official periods/paid amounts
  P-->>M: next remainingTotal
  B->>M: PIN + Smart OTP
  M->>P: POST repayments {installmentNumber,key}
  P->>MV: borrower savings -> settlement
  MV->>F: account transfer
  P->>F: repayment command externalId=repay:hash
  P->>F: list transactions/recover breakdown
  P->>P: save Payment COMPLETED + servicing sync
  P->>A: allocateForRepayment(payment)
  loop each eligible investment
    A->>MV: settlement -> investor savings
    MV->>F: account transfer INVESTOR_RETURN
    A->>A: save return Payment + investment totals
  end
  A-->>I: Tiền return xuất hiện trong savings/portfolio
```

## 18. Known limitations hiện tại

- Chỉ hỗ trợ thanh toán full `remainingTotal` của kỳ kế tiếp; DTO/service không có partial amount.
- Không có early payoff endpoint/branch.
- Penalty/fee được đọc và ghi từ Fineract schedule/transaction breakdown; không có business rule penalty riêng ở Mongo.
- Return allocation dùng investments `CONFIRMED`/`ACTIVE`; nếu dữ liệu investment/acceptance không reconcile, repayment có thể dừng ở reconciliation.
- Allocation không có periodic worker; retry/reconcile là staff actions.
- Loan `REPAID`/`SETTLED` phụ thuộc status Fineract và thời điểm servicing sync sau repayment, không phải chỉ dựa vào tổng Payment local.

## 19. Summary

Repayment hiện tại là official Fineract schedule → full next installment → borrower savings debit → settlement → Fineract repayment → Payment breakdown → servicing sync → investor allocation. Return tiền tới từng investor có movement/payment/idempotency và principal cap. Flow hỗ trợ overdue, fee/penalty và retry/reconciliation; partial repayment và early payoff chưa được implement.

