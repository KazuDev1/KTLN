import json
import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from app.schemas import CreditInput


class PredictorService:

    def __init__(self):
        # 1. Load OHE Encoder & Metadata
        self.ohe = joblib.load("models/ohe_encoder.joblib")

        with open("models/model_metadata.json", "r", encoding="utf-8") as f:
            self.metadata = json.load(f)

        # 2. Load Booster trực tiếp từ XGBoost (Tránh lỗi sklearn_tags)
        self.model = xgb.Booster()
        self.model.load_model("models/xgb_credit_model.json")

    def predict(self, input_data: CreditInput):
        data = input_data.model_dump()

        # 1. Chuyển đổi cờ nhị phân
        data["platform_default_history"] = (
            1 if data["platform_default_history"] == "Y" else 0
        )

        # 2. Tạo DataFrame
        df_input = pd.DataFrame([data])

        # 3. Điền khuyết nếu thiếu loan_int_rate
        if pd.isna(df_input["loan_int_rate"].iloc[0]):
            df_input["loan_int_rate"] = 11.0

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

        # 5. Chuyển sang DMatrix để predict bằng Booster
        dmatrix = xgb.DMatrix(df_final)
        probs = self.model.predict(dmatrix)[0]  # Trả về mảng xác suất

        pred_class_num = int(np.argmax(probs))
        confidence = float(probs[pred_class_num])

        grade_str = self.metadata["grade_mapping_inv"].get(
            str(pred_class_num), "N/A"
        )

        return {
            "predicted_grade": grade_str,
            "confidence_score": round(confidence, 4),
            "message": f"Khách hàng được xếp hạng tín dụng {grade_str} với độ tin cậy {round(confidence*100, 2)}%",
        }