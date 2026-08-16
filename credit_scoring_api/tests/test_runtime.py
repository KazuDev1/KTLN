import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

from src.main import require_internal_api_key
from src.predictor import PredictorService
from src.schemas import CreditInput


ROOT = Path(__file__).resolve().parents[1]


class PredictionRuntimeTests(unittest.TestCase):
    def test_readiness_is_false_without_artifacts(self):
        with tempfile.TemporaryDirectory() as directory:
            service = PredictorService(Path(directory))
            self.assertFalse(service.readiness()["ready"])

    def test_internal_key_is_checked_when_configured(self):
        with patch.dict(os.environ, {"CREDIT_SCORING_INTERNAL_API_KEY": "secret"}):
            require_internal_api_key("secret")
            with self.assertRaises(HTTPException) as raised:
                require_internal_api_key("incorrect")
        self.assertEqual(raised.exception.status_code, 401)

    @unittest.skipUnless(
        (ROOT / "models" / "model.joblib").is_file()
        and (ROOT / "models" / "ohe_encoder.joblib").is_file(),
        "real model artifacts are not available",
    )
    def test_real_model_prediction_uses_the_canonical_contract(self):
        service = PredictorService()
        result = service.predict(
            CreditInput(
                person_age=36,
                person_income=10_000_000,
                person_home_ownership="RENT",
                person_emp_length=3,
                loan_intent="EDUCATION",
                loan_amnt=10_000_000,
                loan_int_rate=18,
                loan_percent_income=10_000_000 / (10_000_000 * 12),
                cb_person_default_on_file="N",
                cb_person_cred_hist_length=4,
            )
        )
        self.assertEqual(result["model_version"], "xgboost-credit-risk-v1")
        self.assertGreaterEqual(result["default_probability"], 0)
        self.assertLessEqual(result["default_probability"], 1)
        self.assertIn(result["risk_level"], {"LOW", "MEDIUM", "HIGH"})


if __name__ == "__main__":
    unittest.main()
