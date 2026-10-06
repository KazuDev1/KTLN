from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

try:
    from .preprocessing_contract import (
        MODEL_VERSION,
        rate_median_from_metadata,
        sha256_file,
        threshold_from_metadata,
        vnd_per_usd_from_metadata,
    )
    from .schemas import CreditInput
    from .utils import pd_to_score, score_to_grade
except ImportError:
    from preprocessing_contract import (
        MODEL_VERSION,
        rate_median_from_metadata,
        sha256_file,
        threshold_from_metadata,
        vnd_per_usd_from_metadata,
    )
    from schemas import CreditInput
    from utils import pd_to_score, score_to_grade

ROOT = Path(__file__).resolve().parents[1]


class PredictorUnavailableError(RuntimeError):
    """Raised when deployable model artifacts are unavailable or inconsistent."""


class PredictorService:
    def __init__(self, models_dir: Path | None = None):
        self.models_dir = models_dir or ROOT / "models"
        self.ohe: Any | None = None
        self.model: Any | None = None
        self.metadata: dict[str, Any] | None = None
        self.load_error: str | None = None
        self._load()

    def _load(self) -> None:
        metadata_path = self.models_dir / "preprocessing_metadata.json"
        model_path = self.models_dir / "model.joblib"
        encoder_path = self.models_dir / "ohe_encoder.joblib"
        try:
            if not metadata_path.is_file() or not model_path.is_file() or not encoder_path.is_file():
                raise PredictorUnavailableError("Required model artifacts are not present")

            with metadata_path.open("r", encoding="utf-8") as stream:
                metadata = json.load(stream)
            if metadata.get("schema_version") != "1.0":
                raise PredictorUnavailableError("Unsupported preprocessing metadata schema")
            if not isinstance(metadata.get("feature_names"), list) or not metadata["feature_names"]:
                raise PredictorUnavailableError("Preprocessing metadata has no feature order")
            rate_median_from_metadata(metadata)
            threshold_from_metadata(metadata)
            vnd_per_usd_from_metadata(metadata)

            expected_checksums = metadata.get("artifacts", {}).get("checksums", {})
            for filename, path in (("model.joblib", model_path), ("ohe_encoder.joblib", encoder_path)):
                expected = expected_checksums.get(filename)
                if expected and sha256_file(path) != expected:
                    raise PredictorUnavailableError(f"Checksum mismatch for {filename}")

            self.ohe = joblib.load(encoder_path)
            self.model = joblib.load(model_path)
            self.metadata = metadata
            self.load_error = None
        except Exception as error:
            self.ohe = None
            self.model = None
            self.metadata = None
            self.load_error = str(error)

    def readiness(self) -> dict[str, str | bool | None]:
        return {
            "ready": self.model is not None and self.ohe is not None and self.metadata is not None,
            "model_version": self.metadata.get("model_version", MODEL_VERSION) if self.metadata else None,
        }

    def _require_ready(self) -> tuple[Any, Any, dict[str, Any]]:
        if self.model is None or self.ohe is None or self.metadata is None:
            raise PredictorUnavailableError("Prediction model is not ready")
        return self.model, self.ohe, self.metadata

    def predict(self, input_data: CreditInput) -> dict[str, Any]:
        model, ohe, metadata = self._require_ready()
        data = input_data.model_dump()

        data["cb_person_default_on_file"] = 1 if data["cb_person_default_on_file"] == "Y" else 0
        vnd_per_usd = vnd_per_usd_from_metadata(metadata)
        # The API boundary is VND/month and VND. Convert exactly once into the
        # original annual-USD training units using the versioned model contract.
        data["person_income"] = data["person_income"] * 12 / vnd_per_usd
        data["loan_amnt"] = data["loan_amnt"] / vnd_per_usd

        df_input = pd.DataFrame([data])
        if pd.isna(df_input["loan_int_rate"].iloc[0]):
            df_input["loan_int_rate"] = rate_median_from_metadata(metadata)

        ohe_columns = metadata["categorical_features"]
        encoded_df = pd.DataFrame(
            ohe.transform(df_input[ohe_columns]),
            columns=ohe.get_feature_names_out(ohe_columns),
        )
        df_final = pd.concat([df_input.drop(columns=ohe_columns), encoded_df], axis=1)

        for column in metadata["feature_names"]:
            if column not in df_final.columns:
                df_final[column] = 0
        df_final = df_final[metadata["feature_names"]]

        default_probability = float(model.predict_proba(df_final)[0, 1])
        predicted_status = int(default_probability >= threshold_from_metadata(metadata))
        derived_score = pd_to_score(default_probability)
        loan_grade = score_to_grade(derived_score)

        # if default_probability < 0.05:
        #     risk_level = "LOW"
        #     recommendation = "Low predicted default risk. Continue standard automated workflow."
        #     message = "The model estimates a low default risk for this application."
        # elif default_probability < 0.12:
        #     risk_level = "MEDIUM"
        #     recommendation = "Moderate predicted risk. Verify income and supporting documents."
        #     message = "The model recommends standard staff review and verification."
        # elif default_probability < 0.20:
        #     risk_level = "HIGH"
        #     recommendation = "Elevated default risk. Requires senior risk officer approval or investor voting."
        #     message = "High risk profile. Enhanced scrutiny required."
        # else:
        #     risk_level = "REJECT"
        #     recommendation = "Reject application. Default probability exceeds maximum platform tolerance."
        #     message = "Application exceeds platform risk threshold."
         if default_probability < 0.10:
            risk_level = "LOW"
            recommendation = "Low predicted default risk. Continue the standard staff review and verify supporting evidence."
            message = "The model estimates a low default risk for this application."
        elif default_probability < 0.25:
            risk_level = "MEDIUM"
            recommendation = "Moderate predicted risk. Verify income and supporting information during staff review."
            message = "The model recommends a standard, evidence-based staff review."
        else:
            risk_level = "HIGH"
            recommendation = "Elevated predicted risk. Perform enhanced review of documents, repayment capacity, and credit evidence."
            message = "The model recommends enhanced staff review before a decision."
        return {
            "predicted_status": predicted_status,
            "default_probability": round(default_probability, 4),
            "credit_score": derived_score,
            "loan_grade": loan_grade,
            "risk_level": risk_level,
            "recommendation": recommendation,
            "model_version": metadata.get("model_version", MODEL_VERSION),
            "message": message,
        }
