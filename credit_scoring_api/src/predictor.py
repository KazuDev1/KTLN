import json
import os
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

import joblib
import pandas as pd

try:
    from .schemas import CreditInput
    from .utils import pd_to_score, score_to_grade
except ImportError:
    from schemas import CreditInput
    from utils import pd_to_score, score_to_grade

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_EXCHANGE_RATE = 25000
EXCHANGE_RATE_API_URL = os.getenv(
    "EXCHANGE_RATE_API_URL",
    "https://v6.exchangerate-api.com/v6/11b8ca11cd2001d3bb1d7263/latest/USD",
)


def get_usd_to_vnd_rate():
    try:
        with urlopen(EXCHANGE_RATE_API_URL, timeout=5) as response:
            payload = json.load(response)
        rate = float(payload["conversion_rates"]["VND"])
        if rate <= 0:
            raise ValueError("Tỷ giá VND không hợp lệ")
        return rate
    except (HTTPError, URLError, KeyError, TypeError, ValueError, TimeoutError) as error:
        print(
            f"Không lấy được tỷ giá từ ExchangeRate-API ({error}); "
            f"sử dụng tỷ giá dự phòng {DEFAULT_EXCHANGE_RATE:.0f} VND/USD."
        )
        return DEFAULT_EXCHANGE_RATE


class PredictorService:

    def __init__(self):
        models_dir = ROOT / "models"
        self.ohe = joblib.load(models_dir / "ohe_encoder.joblib")

        with open(models_dir / "preprocessing_metadata.json", "r", encoding="utf-8") as f:
            self.metadata = json.load(f)

        self.model = joblib.load(models_dir / "model.joblib")
        self.threshold = self.metadata.get("xgboost_threshold", 0.25)
        self.exchange_rate = get_usd_to_vnd_rate()

    def predict(self, input_data: CreditInput):
        data = input_data.model_dump()

        data["cb_person_default_on_file"] = (
            1 if data["cb_person_default_on_file"] == "Y" else 0
        )
        # API nhận thu nhập VNĐ/tháng, còn dataset dùng USD/năm.
        data["person_income"] = data["person_income"] * 12 / self.exchange_rate
        # API nhận khoản vay VNĐ, còn dataset dùng USD.
        data["loan_amnt"] = data["loan_amnt"] / self.exchange_rate

        # 2. Tạo DataFrame
        df_input = pd.DataFrame([data])

        # 3. Điền khuyết bằng median đã học từ tập train
        if pd.isna(df_input["loan_int_rate"].iloc[0]):
            df_input["loan_int_rate"] = self.metadata["rate_median"]

        # 4. One-Hot Encoding
        ohe_cols = ["person_home_ownership", "loan_intent"]
        encoded_df = pd.DataFrame(
            self.ohe.transform(df_input[ohe_cols]),
            columns=self.ohe.get_feature_names_out(ohe_cols),
        )

        df_final = pd.concat(
            [df_input.drop(columns=ohe_cols), encoded_df], axis=1
        )

        # Đảm bảo đủ cột theo metadata
        for col in self.metadata["feature_names"]:
            if col not in df_final.columns:
                df_final[col] = 0

        df_final = df_final[self.metadata["feature_names"]]

        # 1. Tính xác suất nợ xấu (P)
        default_probability = float(self.model.predict_proba(df_final)[0, 1])
        predicted_status = int(default_probability >= self.threshold)
        credit_score = pd_to_score(default_probability)
        loan_grade = score_to_grade(credit_score)

        # 2. Phân luồng hỗ trợ thẩm định viên con người
        if default_probability < 0.10:
            risk_level = "LOW"
            recommendation = "Rủi ro thấp. Ưu tiên duyệt nhanh (Fast-track)."
            msg = "Hồ sơ uy tín cao, rủi ro nợ xấu rất thấp."
        elif default_probability < 0.25:
            risk_level = "MEDIUM"
            recommendation = "Rủi ro trung bình. Cần thẩm định tiêu chuẩn, gọi điện xác minh thu nhập & người tham chiếu."
            msg = "Hồ sơ cần kiểm tra và đối soát kỹ thông tin."
        else:
            risk_level = "HIGH"
            recommendation = "CẢNH BÁO RỦI RO CAO. Cần soi kỹ lỗi hồ sơ, CIC, giấy tờ giả hoặc cân nhắc TỪ CHỐI."
            msg = "Hồ sơ có nguy cơ nợ xấu cao."

        return {
            "predicted_status": predicted_status,
            "default_probability": round(default_probability, 4),
            "credit_score": credit_score,
            "loan_grade": loan_grade,
            "risk_level": risk_level,
            "recommendation": recommendation,
            "message": f"Điểm tín dụng {credit_score} (Hạng {loan_grade}). {msg}",
        }