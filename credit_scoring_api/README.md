# Loan Risk Prediction API

`credit_scoring_api/` is an internal FastAPI/XGBoost service that estimates the
probability of default for one submitted loan application. It is decision
support only: it never approves or rejects a loan.

## Runtime artifacts

The service needs this matching artifact set in `models/`:

- `model.joblib`
- `ohe_encoder.joblib`
- `preprocessing_metadata.json`

Artifacts are intentionally ignored by Git. `GET /health` only confirms the
process is online; `GET /ready` returns `503` until all three are available and
their optional checksums match. The current repository does not include the two
joblib artifacts, so training or a mounted artifact store is required before a
real prediction can run.

Only `python src/train.py` writes deployable artifacts. It creates the model,
encoder, training metadata, canonical preprocessing metadata, and artifact
checksums together. `python src/preprocess.py` creates analysis files under
`data/processed/` and deliberately cannot overwrite runtime model artifacts.
The checked-out development workspace contains a matching artifact set; a
deployment must mount or build the same files before marking `/ready` healthy.

## Canonical request contract

`POST /predict` accepts the model features below. The backend is the only
caller in normal operation.

| Feature | API unit / meaning |
| --- | --- |
| `person_age` | completed years, 18–100 |
| `person_income` | recorded monthly VND income |
| `person_home_ownership` | `OWN`, `MORTGAGE`, `RENT`, or `OTHER` |
| `person_emp_length` | recorded employment years |
| `loan_intent` | exact controlled category |
| `loan_amnt` | loan principal in VND |
| `loan_int_rate` | annual percent; nullable only when the trained median is used |
| `loan_percent_income` | principal divided by annual income, `(monthlyIncome × 12)` |
| `cb_person_default_on_file` | backend-controlled `Y` / `N` feature flag |
| `cb_person_cred_hist_length` | backend-derived credit-history years |

The predictor converts income from VND/month to the original model unit
(USD/year), and principal from VND to USD, exactly once. The fixed VND/USD rate
is versioned in `preprocessing_metadata.json`; no external exchange-rate lookup
is used during scoring.

The current KLTN backend deliberately sends `N` for the default feature and an
internal/minimum-two-year proxy for credit-history length; it does not claim a
CIC or external credit-bureau integration. The XGBoost result is decision
support for the KLTN/MVP, not production banking risk advice.

The output includes `default_probability`, `risk_level`, a staff-facing
`recommendation`, `model_version`, and technical audit values. `predicted_status`
is a model default-risk flag, not a loan decision. The derived Python
`credit_score` must never be used as the P2P borrower credit score.

The admin-configured auto-approval threshold is an operational backend policy,
not a setting in this Python service. The backend compares the returned
`default_probability` with the current `loan-risk` system setting after a
successful assessment.

## Internal authentication

Set `CREDIT_SCORING_INTERNAL_API_KEY` for the Python service and configure the
same value in the backend. When set, `/predict` requires it in
`X-Internal-API-Key`. Backend production validation requires this key.

## Local setup

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python src/train.py
$env:CREDIT_SCORING_INTERNAL_API_KEY = 'local-development-secret'
uvicorn src.main:app --host 127.0.0.1 --port 8001
```

Use these backend settings to enable the real adapter in development:

```dotenv
CREDIT_SCORING_PROVIDER=http
CREDIT_SCORING_API_URL=http://127.0.0.1:8001
CREDIT_SCORING_API_TIMEOUT_MS=5000
CREDIT_SCORING_INTERNAL_API_KEY=local-development-secret
```

The backend logs the selected provider and (for HTTP mode) the API URL at
startup. `http` is an explicit real-model mode: an unavailable Python service
returns `AI_SCORING_UNAVAILABLE` and never falls back to the development
adapter. `development` remains available only when selected explicitly for
isolated local tests. Production always requires the HTTP adapter and its
URL/key configuration.

## Verification

```powershell
python -m unittest discover -s tests
python -m compileall -q src
```
