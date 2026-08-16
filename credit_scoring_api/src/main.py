from __future__ import annotations

import hmac
import os
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, status

try:
    from .predictor import PredictorService, PredictorUnavailableError
    from .schemas import CreditInput, CreditPredictionOutput
except ImportError:
    from predictor import PredictorService, PredictorUnavailableError
    from schemas import CreditInput, CreditPredictionOutput

app = FastAPI(
    title="P2P Lending Loan Risk Prediction API",
    description="Internal XGBoost decision-support service for a single loan application.",
    version="1.0.0",
)

predictor = PredictorService()


def require_internal_api_key(
    x_internal_api_key: Annotated[str | None, Header()] = None,
) -> None:
    configured_key = os.getenv("CREDIT_SCORING_INTERNAL_API_KEY")
    # Local-only runs may omit a key. When configured (required by the backend
    # production configuration), every prediction request must authenticate.
    if configured_key and not (
        x_internal_api_key and hmac.compare_digest(x_internal_api_key, configured_key)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized internal request",
        )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "online"}


@app.get("/ready")
def ready() -> dict[str, str | bool | None]:
    readiness = predictor.readiness()
    if not readiness["ready"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Prediction model is not ready",
        )
    return readiness


@app.post("/predict", response_model=CreditPredictionOutput)
def predict_credit_score(
    data: CreditInput,
    _: None = Depends(require_internal_api_key),
):
    try:
        return predictor.predict(data)
    except PredictorUnavailableError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Prediction model is not ready",
        )
    except ValueError:
        # Do not surface artifact paths, model internals, or raw feature values.
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Prediction request cannot be processed",
        )
