# Investment and funding flow

Tài liệu này mô tả investor xem funding pool, xác nhận đầu tư bằng Smart OTP/PIN, chuyển tiền vào settlement/custody, cập nhật `Investment`, chống overfunding và trigger final agreement/disbursement orchestration.

## 1. Mục tiêu nghiệp vụ

Investor chọn một loan đang `FUNDING`, đặt số tiền theo policy, xác thực giao dịch và chuyển tiền từ savings account của investor vào system settlement account. Khi tổng committed investment bằng principal loan, Loan chuyển `FUNDED`; mỗi investment có acceptance evidence `SMART_OTP`; backend tự thử tạo final funded agreement và đánh giá policy disbursement.

## 2. Actors

- Investor trên Mobile marketplace/confirmation/portfolio.
- `InvestmentController` xác thực Smart OTP và transaction PIN trước khi gọi service.
- `InvestmentService` kiểm tra loan, balance, reservation, transfer và commit investment.
- `FinancialMovementService` thực hiện transfer giữa Fineract savings accounts.
- Fineract savings accounts là nguồn tiền investor và settlement/custody account.
- `ContractService` tạo final agreement khi funding đủ.
- `LoanService` đánh giá và có thể chạy disbursement policy sau final agreement.
- Staff có endpoint retry funding/refund/orchestration cho các trạng thái lỗi.

## 3. Preconditions

- Investor có role `INVESTOR`/`LENDER`, account/eKYC `APPROVED`, transaction PIN và Smart OTP credential `ACTIVE`.
- Loan tồn tại, investor không phải borrower, Loan đang `FUNDING` và còn phần chưa huy động.
- Borrower application contract phải `ACTIVE`, signed hash/version hợp lệ.
- Investor source savings account tồn tại, thuộc investor, active, cùng currency và đủ available balance.
- Amount là số nguyên VND trong `100.000..2.000.000.000` và là bội `100.000` (`investment.policy.ts`).

## 4. End-to-end flow

1. Mobile `InvestmentMarketplaceScreen` gọi `GET /api/v1/investor/loans`, hiển thị loan `FUNDING`, funded progress, amount/term/rate và AI risk projection có trong marketplace response.
2. Investor chọn loan, nhập amount ở `InvestAmount`/`InvestPaymentSource`, xem confirmation và đồng ý điều khoản. Mobile tạo một UUID idempotency key cho intent đầu tư.
3. Mobile yêu cầu transaction PIN rồi Smart OTP; `InvestmentController.create()` verify Smart OTP trước, verify PIN sau. Chỉ khi cả hai hợp lệ mới gọi `InvestmentService.create()`.
4. Service load investor/loan/application contract, resolve source savings account (request hoặc default), kiểm tra ownership và available balance.
5. Trong Mongo transaction, service đọc `fundedAmount`, `reservedFundingAmount`, `loan.amount`; nếu phần đã funded + reserved + amount mới vượt principal thì reject. Atomic `findOneAndUpdate` tăng reservation với filter chứa funding snapshot; tạo `Investment(status=PENDING)` và `FinancialMovement(status=PENDING,type=INVESTMENT_FUNDING)`.
6. Ngoài Mongo transaction, `completeFunding()` gọi `FinancialMovementService.execute(fundingIdempotencyKey)`. Movement debit savings investor và credit settlement/custody. Fineract adapter dùng `accounttransfers`; development adapter cập nhật map account in-memory.
7. Sau transfer completed, `finalizeFunding()` trong transaction tạo/reuse `InvestorAcceptance`, set `Investment=CONFIRMED`, ghi offer id/version/hash, acceptedAt/evidence, giảm reserved amount và tăng funded amount. Nếu funded mới bằng principal, Loan chuyển `FUNDED` và audit `LOAN_FULLY_FUNDED`.
8. `orchestrateIfFullyFunded()` claim orchestration bằng `fundedOrchestrationStatus=PROCESSING`, gọi `ContractService.createForLoan()` để tạo final funded agreement rồi gọi `LoanService.orchestrateFundedLoan()`. Nếu dưới threshold, bước này có thể tiếp tục auto disbursement; nếu manual thì giữ chờ staff.
9. Mobile sau khi create thành công chuyển sang `InvestContractScreen`, màn này là receipt read-only của acceptance đã persisted; final agreement chỉ hiển thị khi loan ở `FUNDED`/sau đó.

## 5. Mobile/Admin flow

### Mobile

- `mobile/src/features/investor/components/investment-marketplace-screen.tsx`: funding pool, sort/pagination và CTA đầu tư.
- `investment-detail-screen.tsx`: portfolio, outstanding principal, repayment history và final agreement.
- `invest-amount.tsx`, `invest-payment-source.tsx`, `invest-confirmation.tsx`: validate amount/source, PIN/Smart OTP và gọi `financeApi.createInvestment()`.
- `invest-contract-screen.tsx`: hiển thị acceptance id/thời điểm và link final agreement; không gửi acceptance request riêng vì acceptance được tạo server trong `finalizeFunding()`.

### Admin

`admin-portal/src/features/oversight/components/investments-page.tsx` xem investment toàn hệ thống. Staff retry funding/refund/orchestration qua `InvestmentStaffController`; các financial actions ghi reason vào audit log.

## 6. Backend execution path

### Discovery and constraints

- `InvestmentController.marketplace()` → `LoanService.marketplace()` lọc `status=FUNDING` và `$expr amount > fundedAmount`.
- `InvestmentController.constraints()` trả `INVESTMENT_POLICY`.
- `InvestmentController.mine()/summary()` → `InvestmentService.listMine()/summary()`; returns được join từ completed `Payment(type=INVESTOR_RETURN)`.

### Create and money movement

- `InvestmentController.create()`/`createDirect()` → `AuthService.verifySmartOtp()` → `verifyTransactionPin()` → `InvestmentService.create()`.
- `InvestmentService.create()` tạo reservation và movement trong `TransactionManagerService.runInTransaction()`.
- `FinancialMovementService.createPending()` có unique `idempotencyKey`; `execute()` claim `PENDING`/`FAILED`/stale `PROCESSING`, kiểm tra provider transfer trước khi tạo transfer mới.
- `InvestmentService.completeFunding()` chỉ gọi `finalizeFunding()` sau movement `completed=true`.

### Acceptance and full funding

- `ensureInvestorAcceptance()` tạo immutable row trong `investor_acceptances` bằng `findOneAndUpdate(...,upsert:true)`.
- Acceptance hash bao gồm investment id/amount, investor/loan, offer hash/id/version và acceptedAt; verification reference chỉ là `smart-otp:{investmentId}`, không lưu OTP.
- `finalizeFunding()` cập nhật loan/investment/audit trong cùng transaction; concurrency filter bao gồm funded/reserved/status snapshot.
- `orchestrateIfFullyFunded()` không tự tạo final agreement nếu Loan chưa thật sự `FUNDED`; lỗi được lưu ở `fundedOrchestrationStatus`, `fundedOrchestrationStep`, failure code và retry count.

## 7. Database changes

| Collection/schema | Field/record tham gia |
|---|---|
| `loans` | `status`, `amount`, `fundedAmount`, `reservedFundingAmount`, application contract reference, funded orchestration status/step/retry. |
| `investments` | investor/loan/amount, source account, funding idempotency key, movement id, `PENDING`→`CONFIRMED`, acceptance id/hash/version, returned totals. |
| `investor_acceptances` | Immutable acceptance evidence, amount, offer binding, `SMART_OTP`, hash/reference. |
| `financial_movements` | `INVESTMENT_FUNDING` transfer from investor savings to settlement, provider reference/Fineract transaction/status. |
| `contracts` | Existing application offer read; new `scope=FUNDED,status=ACTIVE` final agreement after full funding. |
| `payments` | No borrower repayment yet; later `INVESTOR_RETURN` rows are linked by investment/loan. |
| `audit_logs` | Funding reserved/committed, Loan funding updates, full funding, retry/refund/orchestration. |

## 8. External integrations

- Fineract client/account lookup and ownership validation.
- Fineract `/accounttransfers` for savings debit/credit; query-before-create uses external reference.
- Contract PDF/MinIO and `ContractService.createForLoan()` after full funding.
- No separate blockchain transfer is required for funding; blockchain fields are evidence-only when used elsewhere.

## 9. Money movement

```text
Investor savings account
    -- FinancialMovement type INVESTMENT_FUNDING
    -- idempotencyKey = client key or investment-funding:{investorId}:{loanId}:{amount}
    --> System Settlement/Custody savings account
```

Tiền bị debit khi `FinancialMovementService.execute()` gọi `FineractService.transferSavingsFunds()`, sau khi record investment/reservation đã tồn tại. `FinancialMovementService` kiểm tra from/to account, currency, active state và available balance. Nếu provider transfer đã có cùng external reference, execute dùng lại provider result.

## 10. Status transitions

| Before | Action | After | Source |
|---|---|---|---|
| `FUNDING` | Reserve investment + pending movement | Loan reserved tăng; Investment `PENDING`; movement `PENDING` | `InvestmentService.create()` |
| `PENDING` | Savings transfer completed, acceptance commit | Investment `CONFIRMED`; Loan funded tăng; reserved giảm | `finalizeFunding()` |
| `FUNDING` | funded == amount | Loan `FUNDED`; audit `LOAN_FULLY_FUNDED` | `finalizeFunding()` |
| `FUNDED` | funded orchestration claim | `fundedOrchestrationStatus=PROCESSING`, step `FINAL_AGREEMENT` | `orchestrateIfFullyFunded()` |
| `PROCESSING` | Final agreement + disbursement policy success | `COMPLETED` only if Loan becomes `ACTIVE`; otherwise `PENDING` awaiting approval | `orchestrateIfFullyFunded()` |
| pending/failed transfer | release path | Investment `FAILED`, reservation released | `releaseFailedFunding()` |
| cancelled/rejected loan | Staff refund | Investment `REFUNDED`, settlement→investor movement | `InvestmentService.refund()` |
| Loan `ACTIVE`/repayment complete | Servicing/return later | Investment `ACTIVE` then `COMPLETED` when principal fully returned | Loan/payment flows |

`ACTIVE` investment status is set by `LoanService.activateLoanInvestments()` after successful disbursement; initial funding commit is `CONFIRMED`, not immediately `ACTIVE`.

## 11. Idempotency & concurrency

- `Investment.fundingIdempotencyKey` is unique sparse; `FinancialMovement.idempotencyKey` is unique. Repeating a request reuses existing pending/confirmed investment.
- Client key metadata is checked against investor/loan/amount/source; mismatch returns `INVESTMENT_STATE_INVALID`.
- Mongo transaction plus `reservedFundingAmount` prevents two investors from claiming the same remaining principal. `buildFundingConcurrencyFilter()` matches exact funded/reserved values and `status=FUNDING`.
- `finalizeFunding()` is safe to retry: confirmed investment requires its acceptance; upsert acceptance validates all immutable bindings.
- Provider transfer lookup by external reference avoids a second debit after timeout. If transfer succeeded but DB finalization failed, service keeps the investment recoverable rather than releasing funds.
- Orchestration uses an atomic claim and treats stale `PROCESSING` as retryable; duplicate final agreement creation is handled by unique contract index/read-after-duplicate.

## 12. Error handling / retry / reconciliation

- OTP/PIN, eKYC, account ownership, balance, loan state, self-investment, amount or remaining capacity errors stop before movement.
- Transfer failure releases reservation and marks Investment `FAILED` only when the provider transfer is known not to have completed.
- Unknown provider outcome returns `FINANCIAL_TRANSFER_PENDING_RECONCILIATION`; reservation is kept and staff can call `POST /staff/investments/:investmentId/retry-funding`.
- `retryFunding()` requeues failed investment, recreates/reuses pending movement and calls the same idempotent completion path.
- Full-funding orchestration errors become `FAILED` or `RECONCILIATION_REQUIRED`; staff can call `POST /staff/investments/loans/:loanId/financial-orchestration`.
- Refund is explicit staff action after `CANCELLED`/`REJECTED`; no automatic refund worker is present in this code path.

## 13. Security

- Controller requires investor/lender role, approved eKYC and rate limiting.
- Smart OTP and PIN are verified server-side; the service repeats account ownership checks even if Mobile is bypassed.
- Borrower application offer must be `ACTIVE`, signed and hash/version-bound before money movement.
- Acceptance stores hash and opaque provider reference, never OTP value.
- Staff retry/refund/orchestration requires staff role + permission + rate limit + `StaffFinancialActionDto.reason` and writes audit action.

## 14. API endpoints

| Method | Endpoint | Actor | Purpose | Service |
|---|---|---|---|---|
| GET | `/api/v1/investor/loans` | Investor | Funding marketplace | `LoanService.marketplace()` |
| GET | `/api/v1/investor/constraints` | Investor | Amount policy | `INVESTMENT_POLICY` |
| GET | `/api/v1/investor/investments` | Investor | Portfolio/returns | `InvestmentService.listMine()` |
| GET | `/api/v1/investor/investments/summary` | Investor | Portfolio summary | `InvestmentService.summary()` |
| POST | `/api/v1/investor/loans/:loanId/investments` | Investor | Create funding | `InvestmentService.create()` |
| POST | `/api/v1/investor/investments` | Investor | Direct create variant | `InvestmentService.create()` |
| GET | `/api/v1/investor/loans/:loanId/review` | Investor | Read borrower application offer | `ContractService.getInvestorLoanApplicationReview()` |
| GET | `/api/v1/investor/loans/:loanId/application-contract/content` | Investor | Read offer PDF | `ContractService` |
| GET | `/api/v1/investor/loans/:loanId/final-contract[/*]` | Investor | Read final agreement | `ContractService` |
| GET | `/api/v1/staff/investments` | Staff | Investment oversight | `InvestmentService.listForStaff()` |
| POST | `/api/v1/staff/investments/:investmentId/retry-funding` | Staff | Retry failed funding | `InvestmentService.retryFunding()` |
| POST | `/api/v1/staff/investments/:investmentId/refund` | Staff | Refund rejected/cancelled loan | `InvestmentService.refund()` |
| POST | `/api/v1/staff/investments/loans/:loanId/financial-orchestration` | Staff | Retry final agreement/disbursement orchestration | `InvestmentService.retryFundedOrchestration()` |

## 15. Important source files

- `backend/src/modules/investment/investment.controller.ts` — investor APIs and OTP/PIN gate.
- `backend/src/modules/investment/investment.service.ts` — reservation, transfer, acceptance, funding and orchestration.
- `backend/src/modules/investment/schemas/investment.schema.ts` — funding/return fields.
- `backend/src/modules/investment/schemas/investor-acceptance.schema.ts` — immutable acceptance evidence.
- `backend/src/modules/financial-movement/financial-movement.service.ts` and schema — custody transfer/idempotency.
- `backend/src/modules/contract/contract.service.ts` — final agreement.
- `backend/src/modules/loan/loan.service.ts` — marketplace, activation and disbursement orchestration.
- `mobile/src/features/investor/components/investment-marketplace-screen.tsx`, `invest-confirmation.tsx`, `invest-contract-screen.tsx` — current Mobile investor flow.

## 16. Mermaid flowchart

```mermaid
flowchart TD
  A[Investor xem Funding marketplace] --> B[Nhập amount + source]
  B --> C[PIN + Smart OTP]
  C --> D[Controller verifies credentials]
  D --> E[Reserve capacity in Mongo transaction]
  E --> F[Investment PENDING + movement PENDING]
  F --> G[Debit investor savings]
  G --> H[Credit settlement/custody]
  H --> I[Investor acceptance SMART_OTP]
  I --> J[Investment CONFIRMED; Loan fundedAmount tăng]
  J --> K{fundedAmount == amount?}
  K -->|No| L[Loan remains FUNDING]
  K -->|Yes| M[Loan FUNDED + LOAN_FULLY_FUNDED]
  M --> N[Create final agreement]
  N --> O[Evaluate disbursement policy]
```

## 17. Mermaid sequence diagram

```mermaid
sequenceDiagram
  actor I as Investor
  participant M as Mobile
  participant API as Backend
  participant DB as Mongo
  participant F as Fineract Savings
  participant C as Contract/Loan services

  I->>M: Chọn loan, nhập amount, PIN, Smart OTP
  M->>API: POST /investor/loans/:loanId/investments
  API->>API: verifySmartOtp + verifyTransactionPin
  API->>F: Validate source ownership/balance
  API->>DB: Reserve funding + create Investment PENDING + movement PENDING
  API->>F: account transfer investor savings -> settlement
  F-->>API: provider reference/transaction
  API->>DB: Upsert acceptance; commit Investment CONFIRMED + Loan fundedAmount
  alt Full funding
    API->>C: createForLoan(borrower, loan)
    C-->>API: final Contract ACTIVE
    API->>C: orchestrateFundedLoan()
  end
  API-->>M: Investment + persisted acceptance
```

## 18. Known limitations hiện tại

- Acceptance không có endpoint Smart OTP riêng; nó được tạo trong `finalizeFunding()` sau transfer thành công. Mobile contract screen chỉ là receipt.
- Auto final-agreement/disbursement orchestration được trigger từ investment completion hoặc staff retry; không có worker định kỳ riêng cho funded orchestration.
- `retryFunding()` là staff action; không có automatic retry loop cho failed funding.
- Marketplace borrower risk data được trả ở dạng các field AI đã normalize; không thấy supporting documents trong marketplace API.
- Investment aggregation tính `expectedInterest` từ accepted preview; tiền thực nhận lấy từ completed `INVESTOR_RETURN` payments.

## 19. Summary

Investment hiện là flow có custody movement thật: reserve trước, debit investor savings → settlement, rồi mới commit acceptance/investment/funding trong transaction. Capacity/concurrency và provider idempotency đã có. Khi Loan đạt `FUNDED`, final agreement và disbursement policy được orchestration tiếp tục; lỗi chờ staff retry/reconcile.

