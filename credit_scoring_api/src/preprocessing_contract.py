"""Canonical contract shared by training, preprocessing and prediction.

The API accepts monthly VND income and VND loan amounts. The training dataset
uses annual USD income and USD loan amounts, so prediction performs the single,
versioned conversion defined here. Keeping this information with the model
artifacts makes scores reproducible and prevents a live exchange-rate lookup
from changing a decision-support result.
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

PREPROCESSING_SCHEMA_VERSION = "1.0"
MODEL_VERSION = "xgboost-credit-risk-v1"
TARGET = "loan_status"
OHE_COLUMNS = ["person_home_ownership", "loan_intent"]
API_INPUT_FEATURES = [
    "person_age",
    "person_income",
    "person_home_ownership",
    "person_emp_length",
    "loan_intent",
    "loan_amnt",
    "loan_int_rate",
    "loan_percent_income",
    "cb_person_default_on_file",
    "cb_person_cred_hist_length",
]
NUMERIC_FEATURES = [
    "person_age",
    "person_income",
    "person_emp_length",
    "loan_amnt",
    "loan_int_rate",
    "loan_percent_income",
    "cb_person_default_on_file",
    "cb_person_cred_hist_length",
]
XGBOOST_THRESHOLD = 0.25
USD_TO_VND_RATE = 25_000


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_preprocessing_metadata(
    *,
    feature_names: list[str],
    rate_median: float,
    dataset_sha256: str | None = None,
    artifact_checksums: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Build the only runtime preprocessing metadata schema."""

    return {
        "schema_version": PREPROCESSING_SCHEMA_VERSION,
        "model_version": MODEL_VERSION,
        "target": TARGET,
        "positive_class": 1,
        "negative_class": 0,
        "api_input_features": API_INPUT_FEATURES,
        "numeric_features": NUMERIC_FEATURES,
        "categorical_features": OHE_COLUMNS,
        "feature_names": feature_names,
        "missing_value_strategy": {
            "loan_int_rate": {
                "strategy": "median",
                "value": rate_median,
            },
        },
        "encoding": {
            "method": "OneHotEncoder",
            "drop": "first",
            "handle_unknown": "ignore",
        },
        "threshold": {
            "default_probability": XGBOOST_THRESHOLD,
        },
        "units": {
            "api": {
                "person_income": "VND/month",
                "loan_amnt": "VND",
                "loan_int_rate": "percent/year",
                "loan_percent_income": "loan amount / annual income",
            },
            "model": {
                "person_income": "USD/year",
                "loan_amnt": "USD",
            },
            "usd_to_vnd_rate": USD_TO_VND_RATE,
        },
        "artifacts": {
            "encoder_file": "ohe_encoder.joblib",
            "model_file": "model.joblib",
            "checksums": artifact_checksums or {},
        },
        "dataset_sha256": dataset_sha256,
    }


def rate_median_from_metadata(metadata: dict[str, Any]) -> float:
    try:
        value = metadata["missing_value_strategy"]["loan_int_rate"]["value"]
    except (KeyError, TypeError) as error:
        raise ValueError("Preprocessing metadata is missing the loan interest-rate median") from error

    value = float(value)
    if value < 0:
        raise ValueError("Preprocessing metadata contains an invalid loan interest-rate median")
    return value


def threshold_from_metadata(metadata: dict[str, Any]) -> float:
    try:
        value = float(metadata["threshold"]["default_probability"])
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError("Preprocessing metadata is missing the default-probability threshold") from error
    if not 0 < value < 1:
        raise ValueError("Preprocessing metadata contains an invalid default-probability threshold")
    return value


def vnd_per_usd_from_metadata(metadata: dict[str, Any]) -> float:
    try:
        value = float(metadata["units"]["usd_to_vnd_rate"])
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError("Preprocessing metadata is missing the VND/USD conversion rate") from error
    if value <= 0:
        raise ValueError("Preprocessing metadata contains an invalid VND/USD conversion rate")
    return value
