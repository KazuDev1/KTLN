import json
from pathlib import Path

import joblib
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder

ROOT = Path(__file__).resolve().parents[1]
EXCHANGE_RATE = 25000
OHE_COLUMNS = ["person_home_ownership", "loan_intent"]

def prepare_raw_data(df):
    df = df.copy()
    df = df[(df["person_emp_length"] <= 60) & (df["person_age"] <= 100)]
    df["cb_person_default_on_file"] = df["cb_person_default_on_file"].map({"N": 0, "Y": 1})
    df["loan_status"] = pd.to_numeric(df["loan_status"], errors="coerce")
    return df.dropna(subset=["loan_status"])


def load_raw_data():
    return prepare_raw_data(pd.read_csv(ROOT / "data/raw/credit_risk_dataset.csv"))

def fit_transform(train_df, test_df):
    X_train = train_df.drop(columns=["loan_status", "loan_grade"], errors="ignore").copy()
    X_test = test_df.drop(columns=["loan_status", "loan_grade"], errors="ignore").copy()
    y_train = train_df["loan_status"].astype(int)
    y_test = test_df["loan_status"].astype(int)

    print("5. Dien gia tri khuyet...")
    rate_median = float(X_train["loan_int_rate"].median())
    X_train["loan_int_rate"] = X_train["loan_int_rate"].fillna(rate_median)
    X_test["loan_int_rate"] = X_test["loan_int_rate"].fillna(rate_median)

    ohe = OneHotEncoder(drop="first", sparse_output=False, handle_unknown="ignore")
    ohe.fit(X_train[OHE_COLUMNS])
    encoded_train = pd.DataFrame(
        ohe.transform(X_train[OHE_COLUMNS]),
        columns=ohe.get_feature_names_out(OHE_COLUMNS),
        index=X_train.index,
    )
    encoded_test = pd.DataFrame(
        ohe.transform(X_test[OHE_COLUMNS]),
        columns=ohe.get_feature_names_out(OHE_COLUMNS),
        index=X_test.index,
    )
    X_train_final = pd.concat([X_train.drop(columns=OHE_COLUMNS), encoded_train], axis=1)
    X_test_final = pd.concat([X_test.drop(columns=OHE_COLUMNS), encoded_test], axis=1)

    return X_train_final, X_test_final, y_train, y_test, ohe, rate_median


def main():
    print("1. Dang doc du lieu goc...")
    df = load_raw_data()
    train_df, test_df = train_test_split(
        df, test_size=0.2, random_state=42, stratify=df["loan_status"]
    )
    X_train, X_test, y_train, y_test, ohe, rate_median = fit_transform(train_df, test_df)

    processed_dir = ROOT / "data/processed"
    models_dir = ROOT / "models"
    processed_dir.mkdir(parents=True, exist_ok=True)
    models_dir.mkdir(parents=True, exist_ok=True)
    train_export = X_train.copy()
    train_export["loan_status"] = y_train
    test_export = X_test.copy()
    test_export["loan_status"] = y_test
    train_export.to_csv(processed_dir / "credit_train_final.csv", index=False)
    test_export.to_csv(processed_dir / "credit_test_final.csv", index=False)
    joblib.dump(ohe, models_dir / "ohe_encoder.joblib")
    metadata = {
        "feature_names": list(X_train.columns),
        "rate_median": rate_median,
    }
    metadata_path = models_dir / "preprocessing_metadata.json"
    if metadata_path.exists():
        with open(metadata_path, "r", encoding="utf-8") as file:
            existing_metadata = json.load(file)
        if "xgboost_threshold" in existing_metadata:
            metadata["xgboost_threshold"] = existing_metadata["xgboost_threshold"]
    with open(models_dir / "preprocessing_metadata.json", "w", encoding="utf-8") as file:
        json.dump(metadata, file, ensure_ascii=False, indent=4)
    print("-> Da xu ly xong du lieu va luu vao data/processed/")


if __name__ == "__main__":
    main()
