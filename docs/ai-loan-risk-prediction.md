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

| AI feature | Source / trust level | Persisted domain field? | Fallback / provenance |
| --- | --- | --- | --- |
| `person_age` | `User.dateOfBirth`, projected only from a valid approved eKYC DOB | no; computed at scoring time | `EKYC_VERIFIED_DOB` |
| `person_income` | borrower self-declared `BorrowerProfile.monthlyIncome` (VND/month) | yes | `USER_DECLARED` |
| `person_home_ownership` | borrower self-declared controlled enum | yes | `USER_DECLARED` |
| `person_emp_length` | borrower self-declared completed/ongoing years, 0-60 | yes | `USER_DECLARED` |
| `loan_intent` | controlled `Loan.loanIntent`; never inferred from purpose text | yes | `LOAN_APPLICATION` |
| `loan_amnt` | final `Loan.amount` | yes | `LOAN_FINAL_TERMS` |
| `loan_int_rate` | final `Loan.annualInterestRate` | yes | `LOAN_FINAL_TERMS` |
| `cb_person_default_on_file` | fixed `N` KLTN assumption | snapshot only | `SYSTEM_ASSUMPTION` |
| `cb_person_cred_hist_length` | earliest local `Loan.actualDisbursementDate`, completed UTC years | snapshot only | `INTERNAL_CREDIT_HISTORY`; otherwise minimum `2` / `MODEL_MINIMUM_FALLBACK` |
| `loan_percent_income` | `amount / (monthlyIncome * 12)` | no; runtime only | `RUNTIME_DERIVED` |

`User.dateOfBirth` is the canonical cross-module projection. When an eKYC
profile is approved, its valid OCR/corrected DOB is normalized to a calendar
date and projected to `User.dateOfBirth`; rejected, pending, and invalid eKYC
data never overwrite it. A projection failure is audited explicitly rather
than silently being treated as a usable AI value.

If a required source is absent, the backend persists the safe failure code
`LOAN_AI_INPUT_INCOMPLETE` and never invents a value. Mobile provides the
**Financial profile** screen under the borrower profile for three factual
inputs: income, home ownership, and employment length. Legacy
`hasPriorDefault` and `creditHistoryLengthYears` payloads remain accepted
temporarily for older clients but are ignored and are not trusted AI inputs.
The Mobile loan form sends the controlled `loanIntent`. Submission stays
allowed when this profile is incomplete because AI is advisory; the assessment
becomes `RETRY_REQUIRED`, then staff can retry after the profile is completed.

## Input snapshot and model limitation

Every successful assessment stores an internal `Loan.aiInputSnapshot` with
policy version `loan-risk-input-v2`, capture time, all ten feature values, and
their provenance. `Loan.aiInputHash` is a SHA-256 canonical hash of that
snapshot. These fields are not automatically returned to the staff UI. A
re-score replaces the snapshot only when its new score succeeds, so later
profile changes cannot mutate evidence for an earlier result.

`xgboost-credit-risk-v1` was trained with bureau-like default/history features.
The KLTN runtime deliberately supplies `N` for default history and an internal
or minimum-two-year proxy for credit history because it has no CIC or credit
bureau integration. This is suitable for a KLTN/MVP demonstration, not a claim
of production-grade banking or credit-bureau accuracy.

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
