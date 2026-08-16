# AI Loan Risk Prediction Integration

## Domain boundary

There are two intentionally separate systems:

| Concern | Owner | Purpose |
| --- | --- | --- |
| Borrower Credit Score | `BorrowerProfile.creditScore`, P2P credit bands | Borrower eligibility, rating, and credit limit |
| AI Loan Risk Prediction | `Loan.ai*` fields | Probability/risk assessment for one submitted application |

AI prediction never updates a borrower credit score, borrower credit rating, or
credit limit. It never changes a loan to `APPROVED` or `REJECTED`. Those states
remain staff-only decisions.

## Architecture

```text
Loan submit or staff retry
  -> LoanService
  -> CreditScoringPort
  -> HttpCreditScoringAdapter
  -> credit_scoring_api /predict
  -> Mongo Loan.ai* fields
  -> Admin Portal AI risk modal
  -> ADMIN / EMPLOYEE makes the final decision
```

Submission starts scoring in the background after the loan is persisted. A
service outage or incomplete AI input marks the assessment `RETRY_REQUIRED` and
does not roll back the loan submission. The staff endpoint
`POST /api/v1/staff/loans/:id/risk-assessment` reuses a completed result,
returns a running result without launching a duplicate worker, or starts an
idempotent retry.

## Input mapping

| AI feature | Backend source | Transformation |
| --- | --- | --- |
| `person_age` | `User.dateOfBirth` | completed UTC years |
| `person_income` | `BorrowerProfile.monthlyIncome` | recorded VND/month, no backend USD conversion |
| `person_home_ownership` | `BorrowerProfile.homeOwnership` | exact controlled value |
| `person_emp_length` | `BorrowerProfile.employmentLengthYears` | recorded years |
| `loan_intent` | `Loan.loanIntent` | exact controlled taxonomy; never inferred from free text |
| `loan_amnt` | `Loan.amount` | VND |
| `loan_int_rate` | `Loan.annualInterestRate` | annual percent |
| `loan_percent_income` | loan + recorded income | `amount / (monthlyIncome × 12)` once in backend |
| `cb_person_default_on_file` | `BorrowerProfile.hasPriorDefault` | recorded boolean -> `Y/N` in HTTP adapter |
| `cb_person_cred_hist_length` | `BorrowerProfile.creditHistoryLengthYears` | recorded years |

`User.dateOfBirth` is the canonical cross-module projection. When an eKYC
profile is approved, its valid OCR/corrected DOB is normalized to a calendar
date and projected to `User.dateOfBirth`; rejected, pending, and invalid eKYC
data never overwrite it. This best-effort projection is audited and cannot
reverse a completed eKYC approval if secondary persistence is unavailable.

If a required source is absent, the backend persists the safe failure code
`LOAN_AI_INPUT_INCOMPLETE` and never invents a value. Mobile provides the
**Financial & risk profile** screen under the borrower profile for the five
factual inputs. `hasPriorDefault` and `creditHistoryLengthYears` remain
borrower-declared inputs; they are explicitly not represented as CIC or other
verified credit-bureau data. The Mobile loan form sends the controlled
`loanIntent`; the profile workflow is the recovery path for an older borrower
with missing data before staff retries AI assessment.

## Service contract and security

The backend sends VND monthly income and VND principal to Python. Python uses
the model's versioned preprocessing metadata to perform the only unit
conversion. `HttpCreditScoringAdapter` validates all non-2xx, timeout,
connection, JSON, and response-shape failures and maps them to the sanitized
`AI_SCORING_UNAVAILABLE` state.

`CREDIT_SCORING_PROVIDER=http`, `CREDIT_SCORING_API_URL`,
`CREDIT_SCORING_API_TIMEOUT_MS`, and `CREDIT_SCORING_INTERNAL_API_KEY` configure
the adapter. Startup explicitly logs either **HTTP REAL MODEL** or
**DEVELOPMENT MOCK**. `http` never falls back to the mock adapter if the Python
service fails: the submitted loan remains intact and receives
`RETRY_REQUIRED` / `AI_SCORING_UNAVAILABLE`. Production requires HTTP plus
URL/key. The Python service verifies `X-Internal-API-Key` whenever its matching
key is configured.

## Local real-model E2E setup

The checked-in `.env.example` intentionally keeps `development` as a safe local
default. Do not assume it calls XGBoost. To run the real local model, use three
terminals and set the following values in an untracked local backend `.env`:

```dotenv
CREDIT_SCORING_PROVIDER=http
CREDIT_SCORING_API_URL=http://127.0.0.1:8001
CREDIT_SCORING_API_TIMEOUT_MS=5000
CREDIT_SCORING_INTERNAL_API_KEY=local-development-secret
```

```text
Terminal 1 — credit_scoring_api
  cd credit_scoring_api
  .venv\Scripts\Activate.ps1
  python src/train.py              # only when artifacts are absent/stale
  $env:CREDIT_SCORING_INTERNAL_API_KEY = 'local-development-secret'
  uvicorn src.main:app --host 127.0.0.1 --port 8001

Terminal 2 — backend
  cd backend
  npm run start:dev
  # confirm the startup log says: Credit scoring provider: HTTP REAL MODEL

Terminal 3 — borrower Mobile / staff Admin Portal
  complete the borrower Financial & risk profile, submit a loan, then review it
```

Use `GET /health`, `GET /ready`, and a real `/predict` smoke request to
distinguish a running process from a ready model. The `model.joblib` and
`ohe_encoder.joblib` artifacts remain Git-ignored by convention; generate them
with `credit_scoring_api/src/train.py` or mount the approved artifact set.

## Admin review UX

The Admin Portal keeps borrower P2P score/rating in the borrower card and shows
a separate AI risk card. Its centered modal prioritizes default probability,
risk, recommendation, model version, and assessed time. It distinguishes
incomplete borrower inputs from service unavailability without exposing raw
internal codes. AI is decision support only: an authorized staff member can
approve or reject a `CREDIT_ASSESSMENT` loan when AI is complete, unavailable,
or retryable, after a visible confirmation warning. HIGH never auto-rejects and
LOW never auto-approves.
