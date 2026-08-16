from typing import Literal

from pydantic import BaseModel, Field


class CreditInput(BaseModel):
    """Canonical internal request contract for one loan risk prediction.

    ``person_income`` is monthly VND and ``loan_amnt`` is VND. The predictor
    converts them once using the versioned model metadata.
    """

    person_age: int = Field(..., ge=18, le=100)
    person_income: float = Field(..., gt=0, le=1_000_000_000_000)
    person_home_ownership: Literal["OWN", "MORTGAGE", "RENT", "OTHER"]
    person_emp_length: float = Field(..., ge=0, le=60)
    loan_intent: Literal[
        "PERSONAL",
        "EDUCATION",
        "MEDICAL",
        "VENTURE",
        "HOMEIMPROVEMENT",
        "DEBTCONSOLIDATION",
    ]
    loan_amnt: float = Field(..., gt=0, le=1_000_000_000_000)
    loan_int_rate: float | None = Field(default=None, ge=0, le=100)
    loan_percent_income: float = Field(..., gt=0, le=1)
    cb_person_default_on_file: Literal["Y", "N"]
    cb_person_cred_hist_length: int = Field(..., ge=0, le=100)


class CreditPredictionOutput(BaseModel):
    # This is a model default-risk flag, never an approval/rejection decision.
    predicted_status: Literal[0, 1]
    default_probability: float
    credit_score: int
    loan_grade: str
    risk_level: Literal["LOW", "MEDIUM", "HIGH"]
    recommendation: str
    model_version: str
    message: str
