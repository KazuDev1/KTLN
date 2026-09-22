# Disbursement flow

Tài liệu này mô tả đoạn `FUNDED` → final funded agreement → policy/approval → Fineract provisioning/approve/disburse → settlement payout → borrower savings → `ACTIVE`.

## 1. Mục tiêu nghiệp vụ

Chỉ giải ngân một khoản vay đã huy động đủ vốn, có final loan agreement active, borrower acceptance hợp lệ, investor acceptance đầy đủ, settlement đủ tiền và borrower savings account hợp lệ. Fineract là core loan ledger; settlement/custody mới là nguồn chuyển tiền thực tế sang borrower.

## 2. Actors

- Investment completion hoặc system orchestration trigger policy.
- System tự động approve/disburse khoản vay dưới threshold nếu toàn bộ guards đạt.
- Admin/Employee trong Loan Review approve khoản manual hoặc retry lỗi.
- `LoanService` kiểm tra guards, provision, approve/disburse Fineract và payout.
- Fineract loan API và savings transfer API.
- `FinancialMovementService` ghi/execute movement custody → borrower.
- MinIO/ContractService cung cấp final agreement PDF đã finalized.

## 3. Preconditions

`LoanService.disbursementGuards()` yêu cầu tất cả điều kiện sau:

- `Loan.status === FUNDED`.
- `fundedAmount` bằng `amount` theo scaled integer.
- Có `Contract(type=LOAN, scope=FUNDED, status=ACTIVE, finalizedAt != null)`.
- Borrower application signature là `SIGNED`, có signed application hash và final contract borrower acceptance.
- `investorAcceptanceIds` không rỗng; snapshot count khớp, acceptance ids khớp và tổng amount bằng loan amount.
- Settlement account active, cùng currency và available balance ≥ loan amount.
- Borrower receiving account/default savings tồn tại, active và cùng currency; explicit receiving account phải thuộc borrower Fineract client.

Provisioning và disbursement còn kiểm tra product terms/currency, Fineract client/loan state, `fineractProvisioningStatus=PROVISIONED` và funding integrity.

## 4. End-to-end flow

1. Khi `finalizeFunding()` đặt Loan thành `FUNDED`, `InvestmentService.orchestrateIfFullyFunded()` claim `fundedOrchestrationStatus=PROCESSING`, gọi `ContractService.createForLoan()` và sau đó `LoanService.orchestrateFundedLoan()`.
2. `orchestrateFundedLoan()` chỉ đánh giá policy sau khi final agreement active. Nếu guards chưa đủ, Loan giữ `FUNDED` và không tạo quyết định disbursement.
3. `evaluateDisbursementPolicy()` đọc system setting `disbursement`, snapshot threshold/version trên Loan. Nếu `autoDisbursementEnabled=true` và amount `< threshold`, set `AUTO_APPROVED` và gọi `executeDisbursement()` ngay. Amount bằng threshold hoặc lớn hơn threshold là `MANUAL`/`PENDING`.
4. Admin Loan Review thấy nút approve khi `canApprove`; UI mở modal lý do bắt buộc, trim, min 5 ký tự rồi gửi body `{reason}` tới `POST /api/v1/staff/loans/:id/approve-disbursement`.
5. `approveDisbursement()` atomically đổi approval `PENDING` → `MANUALLY_APPROVED`, audit staff action rồi gọi `executeDisbursement()`.
6. `executeDisbursement()` claim Loan `disbursementStatus=PROCESSING` (cho phép stale processing sau 60 giây), kiểm tra guards, gọi `provisionFineractLoan()`.
7. Provision tìm Fineract loan bằng external id `p2p-loan-{loan.id}`. Nếu chưa có, tạo loan bằng accepted terms; lưu Fineract id/account no và `fineractProvisioningStatus=PROVISIONED`. Loan local vẫn `FUNDED`.
8. `disburseFineractLoan()` đọc core loan. Nếu pending approval thì POST Fineract approve; nếu approved/pending thì POST disburse với external id `loan-disbursement:{loan.id}`. Sau đó đọc lại core loan, yêu cầu core status `loanStatusType.active` và `principalOutstanding` tồn tại.
9. Local `fineractDisbursementStatus=DISBURSED`, actual disbursement date/outstanding principal được cập nhật từ core.
10. `payoutBorrowerSavings()` tạo/reuse movement `loan-payout:{loan.id}`, type `BORROWER_DISBURSEMENT`, từ settlement savings sang borrower receiving/default savings và execute transfer.
11. Khi payout completed, local `fineractPayoutStatus=COMPLETED`, `Loan.status=ACTIVE`, investment `CONFIRMED` → `ACTIVE`, audit `LOAN_DISBURSED`, notification borrower.

## 5. Mobile/Admin flow

### Mobile

Borrower không có CTA tự bấm giải ngân. `my-loans-screen.tsx` hiển thị `FUNDED`/`ACTIVE`; `borrower-loan-detail-screen.tsx` và `contract-screen.tsx` cho xem trạng thái/final contract. Sau payout, borrower thấy khoản vay `ACTIVE` và có thể mở repayment schedule.

### Admin

- `admin-portal/src/features/loans/components/loan-review-list.tsx`: hiển thị decision mode/status/guards, nút approve/retry.
- `loan-review-detail.tsx`: approve, retry và funded orchestration cùng modal reason.
- `loan-review-api.ts`: gửi `{ reason: reason.trim() }` cho approve/retry/orchestration.
- `backend/src/modules/loan/staff-loan.controller.ts`: staff roles/permissions, rate limit, `StaffFinancialActionDto` và audit wrapper.

Retry chỉ dành cho `disbursementStatus` `FAILED` hoặc `RECONCILIATION_REQUIRED`; UI không tạo worker tự động.

## 6. Backend execution path

### Policy and approval

- `LoanService.evaluateDisbursementPolicy()` → `getDisbursementPolicy()` → `shouldAutoDisburse()`.
- Default threshold `30_000_000 VND`, strict condition `amount < threshold`; system setting có thể tắt auto hoặc đổi threshold.
- Threshold/version được snapshot trên Loan để quyết định không đổi theo config mới.
- `LoanService.approveDisbursement()` là manual gate; `retryDisbursement()` chỉ nhận approved loan đã failed/reconcilable.

### Fineract

- `LoanService.provisionFineractLoan()` gọi `FineractService.findLoanByExternalId()` hoặc `createLoan()`; HTTP adapter dùng `POST /loans`, development adapter giữ map idempotent.
- `LoanService.disburseFineractLoan()` gọi `FineractService.getLoan()`, `approveLoan()`, `listLoanTransactions()` và `disburseLoan()`.
- HTTP adapter gọi `POST /loans/{id}?command=approve`, `POST /loans/{id}?command=disburse`; development adapter chuyển core loan sang active.
- Sau command, service luôn đọc lại core loan; provider timeout được reconcile bằng core status trước khi quyết định failure.

### Settlement payout

`LoanService.payoutBorrowerSavings()` → `FinancialMovementService.createPending()` → `execute()` → `FineractService.findSavingsTransfer()`/`transferSavingsFunds()`. Đây là movement thật sau khi core loan đã active.

## 7. Database changes

| Collection/schema | Field/record tham gia |
|---|---|
| `loans` | `status`, funded amount, disbursement decision/approval/status, threshold/policy snapshot, provision/disbursement/payout status/timestamps/failure, Fineract ids, actual date, outstanding principal. |
| `contracts` | Final `scope=FUNDED`, `status=ACTIVE`, finalizedAt, borrower/investor acceptance snapshots, PDF key/hash. |
| `investments` | `CONFIRMED` → `ACTIVE` after successful disbursement. |
| `financial_movements` | `BORROWER_DISBURSEMENT`, settlement source, borrower destination, provider/Fineract reference, idempotency key. |
| `audit_logs` | Auto/manual decision, approval, provisioning, core disbursement, payout failure/completion and retry. |
| `notifications` | Borrower success notification after local Loan becomes `ACTIVE`. |

## 8. External integrations

- Fineract loan product/client/loan APIs for provisioning, approval, disbursement, status and schedule.
- Fineract savings/account transfer for custody payout.
- MinIO is involved indirectly through final agreement storage; disbursement guards require the finalized Contract record but do not re-download PDF.

## 9. Money movement

```text
System Settlement/Custody savings
    -- FinancialMovement type BORROWER_DISBURSEMENT
    -- idempotencyKey = loan-payout:{loan.id}
    --> Borrower receiving savings account/default bank account
```

The movement amount is `loan.amount`, currency is `loan.currency ?? 'VND'`. Settlement balance is checked before policy decision and again by movement execution. Fineract loan disbursement is the core loan ledger command; the borrower cash credit is the separate savings movement.

## 10. Status transitions

| Before | Action | After | Source |
|---|---|---|---|
| `FUNDED` | Final agreement/guards valid, policy below threshold | decision `AUTO`, approval `AUTO_APPROVED`, disbursement `PENDING` then execution | `evaluateDisbursementPolicy()` |
| `FUNDED` | Policy at/above threshold | decision `MANUAL`, approval `PENDING`, disbursement `PENDING` | `evaluateDisbursementPolicy()` |
| `PENDING` | Staff approve | approval `MANUALLY_APPROVED`, disbursement `PROCESSING` | `approveDisbursement()`/`executeDisbursement()` |
| processing | Fineract provision succeeds | `fineractProvisioningStatus=PROVISIONED`; Loan remains `FUNDED` | `provisionFineractLoan()` |
| processing | Core approve/disburse + readback succeeds | `fineractDisbursementStatus=DISBURSED` | `disburseFineractLoan()` |
| core disbursed | Settlement payout succeeds | `fineractPayoutStatus=COMPLETED`, disbursement `COMPLETED`, Loan `ACTIVE` | `executeDisbursement()` |
| processing | Known retryable/unknown outcome | disbursement `RECONCILIATION_REQUIRED` | `executeDisbursement()` |
| processing | Known non-retryable provider/business error | disbursement `FAILED` | `executeDisbursement()` |
| `ACTIVE` | payout already completed | same active/completed result | idempotent early return |

`fineractDisbursementStatus`, `fineractPayoutStatus` and `disbursementStatus` are separate operational states; none is a replacement for `Loan.status`.

## 11. Idempotency & concurrency

- Policy evaluation uses an atomic filter that only writes an unset decision; concurrent evaluations reuse the winner.
- Disbursement claim matches `FUNDED`, approved status and pending/failed/reconcilable/stale-processing status. A second live worker receives pending reconciliation/state error.
- Provisioning uses deterministic external id `p2p-loan-{loan.id}` and first queries Fineract; retry does not create another core loan.
- Core disbursement uses deterministic external id `loan-disbursement:{loan.id}` and queries loan transactions before posting command.
- If Fineract command timed out after commit, service re-reads core status; active core loan is treated as disbursed.
- Payout movement key `loan-payout:{loan.id}` is unique. `FinancialMovementService` queries provider transfer by external reference and returns completed movement on retry.
- Local finalization changes Loan to `ACTIVE` only after payout movement completed.

## 12. Error handling / retry / reconciliation

- Missing funding, final contract, acceptance, savings or settlement backing returns `LOAN_NOT_READY_FOR_DISBURSEMENT` before external command.
- Provision failures save `fineractProvisioningStatus=FAILED`; retry re-enters provision and reuses existing core loan if present.
- Core command/readback failures set core or local status to `FAILED`/`RECONCILIATION_REQUIRED`; failure code is safe enum/code, not raw provider detail.
- Payout failure sets `fineractPayoutStatus=FAILED` or `RECONCILIATION_REQUIRED`; core loan remains disbursed and retry resumes payout using same movement key.
- Admin retry endpoint accepts only approved loans with local disbursement `FAILED`/`RECONCILIATION_REQUIRED`; it does not send a second core disbursement when core status is already `DISBURSED`.
- Staff financial action reason is required by `StaffFinancialActionDto` (5–500 chars); current Admin UI modal validates and sends the trimmed reason.

## 13. Security

- Staff endpoints require `StaffOnly`, ADMIN/EMPLOYEE role, disbursement permission and rate limit.
- Approval/retry/orchestration records actor, reason, correlation id, result and resource status in `audit_logs`.
- Guard checks borrower account ownership and settlement/borrower account activity/currency.
- Deterministic provider references and state claims protect against double debit/credit.

## 14. API endpoints

| Method | Endpoint | Actor | Purpose | Service |
|---|---|---|---|---|
| POST | `/api/v1/staff/loans/:id/approve-disbursement` | Admin/Employee | Manual approve + execute | `LoanService.approveDisbursement()` |
| POST | `/api/v1/staff/loans/:id/retry-disbursement` | Admin/Employee | Retry failed/reconcilable disbursement | `LoanService.retryDisbursement()` |
| POST | `/api/v1/staff/loans/:id/financial-orchestration` | Admin/Employee | Retry funded final-agreement/disbursement orchestration | `LoanService.orchestrateFundedLoan()` |
| POST | `/api/v1/staff/investments/loans/:id/financial-orchestration` | Admin/Employee | Same funded orchestration entry via investment staff controller | `InvestmentService.retryFundedOrchestration()` |
| GET | `/api/v1/staff/loans/review` | Staff | Read guards/status/actions | `LoanService.getReviewableLoans()` |
| GET | `/api/v1/staff/settings/disbursement` | Admin | Read auto policy | `SystemSettingsService.getDisbursementPolicy()` |
| PUT | `/api/v1/staff/settings/disbursement` | Admin | Save enabled/threshold | `SystemSettingsService.saveSection()` |

## 15. Important source files

- `backend/src/modules/loan/loan.service.ts` — `disbursementGuards()`, `evaluateDisbursementPolicy()`, `approveDisbursement()`, `retryDisbursement()`, `executeDisbursement()`, `provisionFineractLoan()`, `disburseFineractLoan()`, `payoutBorrowerSavings()`.
- `backend/src/modules/loan/loan-disbursement.policy.ts` — default `30_000_000`, strict threshold comparison and statuses.
- `backend/src/modules/loan/staff-loan.controller.ts` — staff routes, permissions, reason/audit wrapper.
- `backend/src/modules/financial-movement/financial-movement.service.ts` and schema — payout transfer and provider idempotency.
- `backend/src/modules/system-settings/system-settings.service.ts` — policy config/snapshot source.
- `backend/src/modules/contract/contract.service.ts` — final agreement prerequisites and immutable PDF.
- `admin-portal/src/features/loans/components/loan-review-list.tsx`, `loan-review-detail.tsx`, `loan-review-api.ts` — Admin actions and reason modal.

## 16. Mermaid flowchart

```mermaid
flowchart TD
  A[Loan FUNDED] --> B[Final agreement ACTIVE]
  B --> C{Disbursement guards}
  C -->|Fail| D[Remain FUNDED; no execution]
  C -->|Pass| E{amount < configured threshold?}
  E -->|Yes + auto enabled| F[AUTO_APPROVED]
  E -->|No| G[MANUAL PENDING]
  G --> H[Admin approve with reason]
  F --> I[Claim disbursement PROCESSING]
  H --> I
  I --> J[Provision Fineract loan]
  J --> K[Approve core loan if needed]
  K --> L[Disburse core loan]
  L --> M[Settlement -> borrower savings]
  M --> N[Loan ACTIVE; investments ACTIVE]
  I -->|FAILED/RECONCILIATION_REQUIRED| O[Admin retry]
  O --> I
```

## 17. Mermaid sequence diagram

```mermaid
sequenceDiagram
  participant Inv as Investment completion/System
  participant Admin as Admin Portal
  participant API as LoanService
  participant C as Contract
  participant F as Fineract
  participant MV as FinancialMovement
  participant B as Borrower savings

  Inv->>API: orchestrateFundedLoan(loanId)
  API->>C: find final ACTIVE agreement
  API->>API: disbursementGuards + evaluate policy
  alt Manual policy
    Admin->>API: POST approve-disbursement {reason}
  end
  API->>API: claim disbursement PROCESSING
  API->>F: find/create loan externalId p2p-loan:{id}
  API->>F: approve loan if pending
  API->>F: list transactions + disburse externalId loan-disbursement:{id}
  F-->>API: core ACTIVE + outstanding
  API->>MV: create/execute loan-payout:{id}
  MV->>F: account transfer settlement -> borrower
  F-->>MV: provider transaction
  MV-->>API: COMPLETED
  API-->>API: Loan ACTIVE, investments ACTIVE, audit/notification
```

## 18. Known limitations hiện tại

- Không có periodic auto-disbursement retry worker; auto execution chỉ được trigger khi funded orchestration chạy.
- Không có trạng thái `WAITING_FOR_DISBURSEMENT` riêng trong Loan enum; trạng thái chờ được biểu diễn bởi `Loan=FUNDED` cùng decision/approval/disbursement sub-status.
- Threshold chỉ auto cho amount **nhỏ hơn** threshold; bằng threshold đi manual.
- Nếu final agreement hoặc settlement backing chưa đủ, policy không được snapshot; cần orchestration/staff retry sau khi dữ liệu sẵn sàng.
- `reconcileLegacyDisbursementDecisions()` là compatibility pass một lần; không thay thế worker retry định kỳ.

## 19. Summary

Disbursement đã có đầy đủ guard, auto/manual decision, Fineract provision→approve→disburse, custody payout, state/audit/idempotency và admin retry. Kết quả thành công là Fineract active, settlement đã chuyển đủ tiền, Loan `ACTIVE`, investments `ACTIVE`; retry không phát lệnh disburse hoặc payout trùng.

