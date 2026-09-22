# Loan application and contract flow

Tài liệu này mô tả flow tạo hồ sơ vay, tài liệu chứng minh mục đích vay, application contract, chấm điểm tín dụng và quyết định mở gọi vốn theo code hiện tại.

## 1. Mục tiêu nghiệp vụ

Borrower nhập điều khoản khoản vay, xem lịch trả nợ dự kiến, gửi hồ sơ, ký application contract, sau đó hồ sơ được chấm điểm và được quyết định `AUTO`, `ASSISTED` hoặc `MANUAL`. Hồ sơ được đưa sang `FUNDING` khi hệ thống hoặc staff quyết định chấp thuận. Final loan agreement chỉ xuất hiện sau khi gọi vốn đủ và các investor acceptance đã được lưu; phần đó được mô tả nối tiếp trong flow 02.

## 2. Actors

- Borrower trên Mobile tạo hồ sơ, upload tài liệu và ký application contract.
- Backend `LoanController`, `ContractController` và các service kiểm tra quyền sở hữu, điều khoản và trạng thái.
- Fineract tính lịch preview, cung cấp loan product/client và là nguồn dữ liệu core banking.
- MinIO lưu PDF hợp đồng, chữ ký handwritten và supporting document riêng tư.
- Credit scoring adapter gọi model HTTP, development adapter hoặc disabled adapter tùy config.
- `CreditScoringRecoveryService` khôi phục các lượt scoring lỗi/chậm.
- Staff/Admin xem review, yêu cầu scoring lại, approve/reject hoặc mở funding.

## 3. Preconditions

- User là borrower, account `ACTIVE`, eKYC `APPROVED`, transaction PIN đã thiết lập.
- Borrower profile có credit score/risk data hợp lệ; không có khoản vay `ACTIVE`/`OVERDUE` vi phạm eligibility.
- Borrower có Fineract client và product đang active.
- Request amount, term, rate nằm trong giới hạn product và credit limit của borrower.
- Nếu có `receivingAccountId`, account phải thuộc Fineract client của borrower.

Các điều kiện được kiểm tra ở `LoanService.checkEligibility()` và `LoanService.validateLoanInput()` (`backend/src/modules/loan/loan.service.ts`).

## 4. End-to-end flow

1. Mobile `LoanApplyScreen` tải eligibility và product bằng `GET /api/v1/borrower/loans/eligibility` và `GET /api/v1/borrower/loans/products`.
2. Borrower chọn product, nhập `amount`, `termMonths`, `requestedInterestRate`, `purpose`, product-derived `loanIntent` và tùy chọn tài khoản nhận tiền. Mobile kiểm tra amount là số nguyên, trong min/max và bội `100.000 VND` (`mobile/src/features/finance/loan-amount.constants.ts`); backend vẫn là nguồn kiểm tra cuối.
3. Borrower chọn local PDF/JPEG/PNG supporting documents. File chưa có `loanId`, nên chỉ được giữ trong state Mobile ở giai đoạn preview.
4. Mobile gọi stateless `POST /api/v1/borrower/loans/repayment-preview`. Backend revalidate input, gọi `FineractService.calculateLoanSchedule()`, tính phí/lãi/tổng trả và trả `previewFingerprint`.
5. Preview không ghi `Loan`, `Contract`, MinIO object, Fineract loan hay `Investment`.
6. Mobile gọi `POST /api/v1/borrower/loans` với cùng input và fingerprint. `LoanService.submitApplication()` tính lại schedule và chỉ tạo/reuse một hồ sơ `SUBMITTED` theo fingerprint.
7. Sau khi có `loanId`, Mobile upload từng file qua multipart `POST /api/v1/borrower/loans/:loanId/supporting-documents`. Chỉ khi tất cả upload thành công Mobile mới gọi `POST /api/v1/borrower/loans/:loanId/application-contract`.
8. Backend tạo application contract PDF versioned, upload MinIO, ghi `Contract(scope=APPLICATION,status=PENDING)` và project id/version lên Loan.
9. Borrower xem review/PDF. Handwritten signature upload PNG lên MinIO; SmartCA tạo transaction, borrower confirm trong provider mock rồi ký contract. Contract chuyển `ACTIVE`, lưu hash/evidence; Loan được project `applicationSignatureStatus=SIGNED`.
10. Với hồ sơ Mobile đã tạo trực tiếp ở `SUBMITTED`, việc ký application contract gọi tiếp legacy-compatible `POST /api/v1/borrower/loans/:id/submit`; service thấy hồ sơ đã `SUBMITTED` và khởi động scoring nếu chưa chạy. Với flow `/draft` cũ, `/submit` kiểm tra chữ ký trước khi chuyển draft thành submitted.
11. `executeAiScoring()` claim Loan sang `CREDIT_ASSESSMENT`, build input snapshot, gọi `CreditScoringPort.scoreLoan()`, lưu AI result trên chính Loan, rồi evaluate operational policy. Auto approval chuyển thẳng `FUNDING`; pending decision chờ staff.

## 5. Mobile/Admin flow

### Mobile

- `mobile/src/features/finance/components/loan-apply-screen.tsx`: chọn product, nhập amount/term/rate/purpose, chọn tài liệu.
- `mobile/src/features/finance/components/loan-preview-screen.tsx`: gọi preview; sau submit upload tài liệu; retry từng upload thất bại; mở review.
- `mobile/src/features/finance/components/loan-application-review-screen.tsx`: đọc application contract, chọn handwritten/SmartCA, ký và submit.
- `mobile/src/features/finance/api/finance.api.ts`: API client cho preview, submit, supporting document, SmartCA và contract.

Mobile local document status có `PENDING`, `UPLOADING`, `UPLOADED`, `FAILED`. Đây là trạng thái UX; database chỉ lưu document `UPLOADED` hoặc `DELETED`.

### Admin

`admin-portal/src/features/loans/components/loan-review-list.tsx` và `loan-review-detail.tsx` gọi review/risk-assessment/approve/reject/open-funding. Admin có thể thấy score, decision mode/outcome, accepted terms và supporting documents; việc approve/reject là staff action có audit log.

## 6. Backend execution path

### Input and preview

- `LoanController.previewRepaymentFromInput()` → `LoanService.previewRepaymentFromInput()` → `validateLoanInput()` → `calculateRepaymentPreview()` → `FineractService.calculateLoanSchedule()`.
- Fingerprint là SHA-256 của product, principal, term, rate, expected date, installments và summary; được tạo bởi `LoanService.generatePreviewFingerprint()`.

### Submission

- `LoanController.submitApplication()` → `LoanService.submitApplication()`.
- Tạo `SUBMITTED`, snapshot `acceptedRepaymentPreview`, accepted fee/rate/product terms, `submittedAt`, `termsSnapshottedAt`, reset scoring state.
- Unique partial index `{ borrowerId, draftCreationFingerprint, status in active application statuses }` và re-read sau duplicate key bảo đảm retry cùng preview không tạo hồ sơ thứ hai.

### Application contract/signature

- `ContractController.ensureApplicationContract()` → `ContractService.ensureLoanApplicationContract()`.
- `ContractService.signLoanApplicationContract()` xử lý handwritten hoặc SmartCA, kiểm tra current contract id/version/hash rồi atomic update từ `PENDING` sang `ACTIVE`.
- SmartCA transaction nằm trong `smart_ca_signing_transactions`; callback/retry có nhánh reconcile transaction đã `SIGNED` nhưng contract chưa project.

### Credit scoring and policy

- `LoanService.executeAiScoring()` → `claimAiScoring()` → `runAiScoring()` → `CreditScoringPort.scoreLoan()`.
- Runtime provider được chọn bởi `integrations.creditScoringProvider`: HTTP (`backend/src/integrations/http-credit-scoring.adapter.ts`), development mock hoặc disabled.
- AI fields (`aiRiskScore`, `aiProbabilityOfDefault`, `aiRiskLevel`, `aiRecommendation`, input hash/snapshot) nằm trên `Loan`; không có collection `credit_scoring_ai` riêng trong code hiện tại.
- `evaluateLoanDecision()` chỉ dùng probability of default, hard blockers và policy settings. `AUTO` + `APPROVED` set Loan `FUNDING`; `ASSISTED`/`MANUAL` để `CREDIT_ASSESSMENT` với `decisionOutcome=PENDING` cho staff.
- `CreditScoringRecoveryService` chạy startup và interval, claim `PENDING`/`RETRY_REQUIRED` hoặc stale `RUNNING`, giới hạn attempts và backoff.

## 7. Database changes

| Collection/schema | Field/record tham gia |
|---|---|
| `loans` (`Loan`) | Input terms, `status`, `fundedAmount`, fingerprint, accepted preview, application signature projection, AI score/status/failure/policy snapshot. |
| `contracts` (`Contract`) | `scope=APPLICATION`, version, material/document hash, PDF object key, signature method/evidence, `status`. |
| `loan_supporting_documents` | One row per uploaded file: type, original name, MIME, size, SHA-256, bucket/key, `UPLOADED`/`DELETED`. |
| `smart_ca_signing_transactions` | Provider transaction, contract hash/version, status, certificate metadata, expiry. |
| `audit_logs` | Submission, contract generation/signing, scoring, policy decision, staff review events. |
| `users`, `borrower_profiles` | eKYC/account/PIN and credit/risk inputs used for eligibility and scoring. |

Supporting document object key thực tế: `loans/{loanId}/supporting-documents/{documentId}/{sha256}.{pdf|jpg|png}` trong bucket config `storage.supportingDocumentBucket` (mặc định `loan-document-private`).

## 8. External integrations

- Fineract: client/product lookup, ownership validation, preview schedule calculation.
- MinIO/S3: private application PDF, signature PNG và supporting documents; trả signed read URL.
- SmartCA provider: tạo/confirm signing transaction khi method `SMART_CA`.
- HTTP credit scoring provider: gọi `scoreLoan(loanPublicId,input)` nếu config chọn `http`.

## 9. Money movement

Flow này chưa di chuyển tiền. Preview chỉ gọi tính schedule. Submission/contract/scoring chỉ ghi Loan/Contract/document/evidence; debit investor và custody bắt đầu ở flow 02.

## 10. Status transitions

| Before | Action | After | Source |
|---|---|---|---|
| none | Legacy `POST /draft` | `DRAFT` | `LoanService.createDraft()` |
| none or `DRAFT` | Final submit with valid fingerprint | `SUBMITTED` | `LoanService.submitApplication()` |
| `DRAFT`/`SUBMITTED` | AI claim | `CREDIT_ASSESSMENT`, `aiScoringStatus=RUNNING` | `claimAiScoring()` |
| `CREDIT_ASSESSMENT` | AI unavailable/disabled/retryable | `CREDIT_ASSESSMENT`, `RETRY_REQUIRED` | `markAiScoringPending()`/`runAiScoring()` |
| `CREDIT_ASSESSMENT` | AI completed, policy pending | stays `CREDIT_ASSESSMENT`, decision `ASSISTED`/`MANUAL` + `PENDING` | `applyOperationalLoanDecision()` |
| `CREDIT_ASSESSMENT` | Auto policy approves | `FUNDING`, decision `AUTO` + `APPROVED` | `applyOperationalLoanDecision()` |
| `CREDIT_ASSESSMENT` | Staff approve | `FUNDING`, decision `MANUAL`/`ASSISTED` + `APPROVED` | `LoanService.approveLoan()` |
| `CREDIT_ASSESSMENT` | Staff reject | `REJECTED` | `LoanService.rejectLoan()` |
| application `PENDING` | Borrower signs | contract `ACTIVE`; Loan projection `SIGNED` | `ContractService.signLoanApplicationContract()` |
| funded application | `ContractService.createForLoan()` later | funded contract `ACTIVE`; Loan remains `FUNDED` | Flow 02 |

`SIGNED` là application contract/signature state, không phải giá trị trong `Loan.status`. Tương tự `FULLY_FUNDED` là business event `LOAN_FULLY_FUNDED`, còn enum Loan dùng `FUNDED`.

## 11. Idempotency & concurrency

- Preview fingerprint được tính lại server-side; input fingerprint mismatch trả `LOAN_PREVIEW_STALE`.
- Final submission reuse `draftCreationFingerprint` trong các active application statuses; duplicate insert re-read winner.
- Application contract material hash/version và unique `{loanId, scope, version}` giúp regenerate unsigned contract nhưng giữ signed contract immutable.
- Signature update filter yêu cầu current id/version/hash và `status=PENDING`; retry một signature đã active trả evidence hiện có.
- SmartCA pending transaction được reuse theo borrower/loan/contract hash/version; transaction signed nhưng contract chưa active được reconcile.
- Scoring dùng atomic Mongo claim `RUNNING`; recovery chỉ nhận stale RUNNING, retryable status và bounded attempts.

## 12. Error handling / retry / reconciliation

- Invalid product/amount/rate/term, credit limit, ownership hoặc eligibility bị chặn trước persistence.
- Preview stale bắt Mobile tải lại preview.
- MinIO failure trả `LOAN_DOCUMENT_UNAVAILABLE`; DB failure sau storage có compensation delete object. Không có retry API database cho supporting document; Mobile chỉ retry upload file chưa `UPLOADED`.
- Scoring phân loại missing-input/transient/permanent, lưu safe error code, backoff và notify pending manual review khi hết attempts.
- Contract/PDF generation failure không tạo active contract; unsigned contract có thể tạo version mới.
- Các lỗi quan sát được trong test không được sửa trong nhiệm vụ documentation này; xem mục 18.

## 13. Security

- JWT/role `BORROWER`, `ApprovedEkycGuard` và ownership query `borrowerId` bảo vệ borrower APIs.
- Application contract phải đúng current contract id/version; signature hash phải bằng document hash.
- Handwritten signature chỉ nhận base64 PNG hợp lệ rồi lưu private MinIO; SmartCA lưu provider reference/certificate metadata, không lưu OTP.
- AI input snapshot/hash dùng provenance; provider error raw không ghi vào public failure field.
- Staff routes dùng staff roles/permissions; audit log ghi submission, signing, scoring và decision.

## 14. API endpoints

| Method | Endpoint | Actor | Purpose | Service |
|---|---|---|---|---|
| GET | `/api/v1/borrower/loans/eligibility` | Borrower | Eligibility gate | `LoanService.checkEligibility()` |
| GET | `/api/v1/borrower/loans/products` | Borrower | Product/limits | `LoanService.listProducts()` |
| POST | `/api/v1/borrower/loans/repayment-preview` | Borrower | Stateless preview | `LoanService.previewRepaymentFromInput()` |
| POST | `/api/v1/borrower/loans` | Borrower | Final application create/reuse | `LoanService.submitApplication()` |
| POST | `/api/v1/borrower/loans/draft` | Borrower | Legacy draft | `LoanService.createDraft()` |
| POST | `/api/v1/borrower/loans/:id/submit` | Borrower | Legacy submit/sign repair | `LoanService.submitLoan()` |
| POST/GET/DELETE | `/api/v1/borrower/loans/:id/supporting-documents[/:documentId]` | Borrower | Upload/list/read/delete evidence | `LoanSupportingDocumentService` |
| POST/GET | `/api/v1/borrower/loans/:id/application-contract` | Borrower | Generate/read application PDF | `ContractService` |
| POST | `/api/v1/borrower/loans/:id/application-contract/sign` | Borrower | Sign application | `ContractService.signLoanApplicationContract()` |
| POST/GET | `/api/v1/borrower/loans/:id/application-contract/smart-ca/transactions[/:transactionId/confirm]` | Borrower | SmartCA transaction | `ContractService` |
| GET | `/api/v1/borrower/loans/:id/review` | Borrower | Review contract/loan | `ContractService.getLoanApplicationReview()` |
| GET | `/api/v1/staff/loans/review` | Staff | Review list | `LoanService.getReviewableLoans()` |
| POST | `/api/v1/staff/loans/:id/risk-assessment` | Staff | Request/retry scoring | `LoanService.requestAiRiskAssessment()` |
| POST | `/api/v1/staff/loans/:id/approve` | Staff | Manual approval | `LoanService.approveLoan()` |
| POST | `/api/v1/staff/loans/:id/reject` | Staff | Manual rejection | `LoanService.rejectLoan()` |
| POST | `/api/v1/staff/loans/:id/open-funding` | Staff | Open funding for approved record | `LoanService.openFunding()` |

## 15. Important source files

- `backend/src/modules/loan/loan.controller.ts` — borrower endpoints.
- `backend/src/modules/loan/loan.service.ts` — validation, preview, submit, scoring, policy and review.
- `backend/src/modules/loan/schemas/loan.schema.ts` — Loan fields/statuses.
- `backend/src/modules/loan/loan-supporting-document.service.ts` — MinIO + document collection flow.
- `backend/src/modules/loan/loan-supporting-document.controller.ts` — multipart/read/delete endpoints.
- `backend/src/modules/contract/contract.service.ts` — application/funded contract, SmartCA and evidence.
- `backend/src/modules/contract/contract.controller.ts` — borrower contract routes.
- `backend/src/modules/loan/credit-scoring-recovery.service.ts` — recovery worker.
- `backend/src/modules/loan/loan-decision.policy.ts` — AUTO/ASSISTED/MANUAL evaluation.
- `mobile/src/features/finance/components/loan-apply-screen.tsx`, `loan-preview-screen.tsx`, `loan-application-review-screen.tsx` — current Mobile flow.

## 16. Mermaid flowchart

```mermaid
flowchart TD
  A[Borrower nhập product, amount, term, rate, purpose] --> B[POST repayment-preview]
  B --> C[Fineract calculateLoanSchedule]
  C --> D[Preview + previewFingerprint]
  D --> E[POST borrower loans]
  E --> F[Loan SUBMITTED]
  F --> G[Upload supporting documents to MinIO]
  G --> H[Generate APPLICATION contract PDF]
  H --> I[Contract PENDING]
  I --> J{Borrower signature}
  J -->|Handwritten/SmartCA| K[Contract ACTIVE; Loan signature projection SIGNED]
  K --> L[AI scoring CREDIT_ASSESSMENT]
  L --> M{Operational policy}
  M -->|AUTO approved| N[Loan FUNDING]
  M -->|ASSISTED/MANUAL pending| O[Staff review]
  O -->|Approve| N
  O -->|Reject| P[Loan REJECTED]
  N --> Q[Flow 02: investment/funding]
```

## 17. Mermaid sequence diagram

```mermaid
sequenceDiagram
  actor B as Borrower
  participant M as Mobile
  participant API as Backend
  participant F as Fineract
  participant S as MinIO
  participant AI as Credit scoring

  B->>M: Nhập điều khoản/chọn tài liệu
  M->>API: POST /borrower/loans/repayment-preview
  API->>F: calculateLoanSchedule
  F-->>API: schedule
  API-->>M: preview + fingerprint
  M->>API: POST /borrower/loans + fingerprint
  API->>F: validate client/product + recalculate schedule
  API-->>M: Loan SUBMITTED + loanId
  M->>API: multipart supporting document(s)
  API->>S: PutObject private key
  API-->>M: UPLOADED document view
  M->>API: POST application-contract
  API->>S: PutObject application PDF
  API-->>M: Contract PENDING
  B->>M: Ký handwritten hoặc SmartCA
  M->>API: sign/confirm
  API->>S: Lưu signature PNG nếu handwritten
  API-->>M: Contract ACTIVE
  API->>AI: scoreLoan(input snapshot)
  AI-->>API: score, PD, risk
  API-->>API: evaluateLoanDecision
  API-->>M: FUNDING hoặc pending staff review
```

## 18. Known limitations hiện tại

- Supporting document schema chỉ có `UPLOADED` và `DELETED`; `PENDING`, `UPLOADING`, `FAILED` chỉ là local Mobile state, không có server-side upload retry record.
- Supporting documents không được dùng làm guard bắt buộc trong `submitApplication()`; code hiện tại cho phép submit không có file.
- `POST /borrower/loans` tạo `SUBMITTED` trước upload tài liệu và trước application contract; lỗi upload không rollback Loan.
- Auto approval policy hiện được đánh giá khi AI scoring hoàn tất; không có bulk re-evaluation (`applyAutoApprovalPolicy()` trả 0).
- Endpoint `POST /borrower/loans/:id/contract/sign` và funded-contract legacy path vẫn tồn tại, nhưng flow mới dùng application contract và không yêu cầu borrower ký lần hai.
- AI result là các field trên Loan; không có collection lịch sử model riêng.

## 19. Summary

Code hiện tại hỗ trợ stateless preview → final `SUBMITTED` application → upload evidence → immutable application contract → một lần borrower signature → AI scoring/recovery → `AUTO` hoặc staff decision → `FUNDING`. `FUNDED`/final agreement/disbursement bắt đầu ở ba tài liệu tiếp theo.

