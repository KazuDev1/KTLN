import json
import time
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
import xgboost as xgb
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder

from generate_charts import (
    save_feature_importance,
    save_roc_curve,
    save_confusion_matrix,
    save_grade_distribution,
)
from utils import pd_to_score, score_to_grade

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "models"
CHARTS = ROOT / "charts"
EXCHANGE_RATE = 25000
OHE_COLUMNS = ["person_home_ownership", "loan_intent"]
XGBOOST_THRESHOLD = 0.25
TARGET = "loan_status"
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

def prepare_data():
    raw = pd.read_csv(ROOT / "data/raw/credit_risk_dataset.csv")
    raw = raw[(raw["person_emp_length"] <= 60) & (raw["person_age"] <= 100)].copy()
    raw["cb_person_default_on_file"] = raw["cb_person_default_on_file"].map(
        {"N": 0, "Y": 1}
    )
    raw["loan_status"] = pd.to_numeric(raw["loan_status"], errors="coerce")
    raw = raw.dropna(subset=["loan_status"])

    train_df, test_df = train_test_split(
        raw, test_size=0.2, random_state=42, stratify=raw["loan_status"]
    )

    X_train = train_df.drop(columns=["loan_status", "loan_grade"], errors="ignore").copy()
    X_test = test_df.drop(columns=["loan_status", "loan_grade"], errors="ignore").copy()
    y_train = train_df["loan_status"].astype(int)
    y_test = test_df["loan_status"].astype(int)

    rate_median = float(X_train["loan_int_rate"].median())
    X_train["loan_int_rate"] = X_train["loan_int_rate"].fillna(rate_median)
    X_test["loan_int_rate"] = X_test["loan_int_rate"].fillna(rate_median)

    encoder = OneHotEncoder(drop="first", sparse_output=False, handle_unknown="ignore")
    encoder.fit(X_train[OHE_COLUMNS])
    encoded_train = pd.DataFrame(
        encoder.transform(X_train[OHE_COLUMNS]),
        columns=encoder.get_feature_names_out(OHE_COLUMNS),
        index=X_train.index,
    )
    encoded_test = pd.DataFrame(
        encoder.transform(X_test[OHE_COLUMNS]),
        columns=encoder.get_feature_names_out(OHE_COLUMNS),
        index=X_test.index,
    )
    X_train = pd.concat([X_train.drop(columns=OHE_COLUMNS), encoded_train], axis=1)
    X_test = pd.concat([X_test.drop(columns=OHE_COLUMNS), encoded_test], axis=1)

    return X_train, X_test, y_train, y_test, encoder, rate_median

def train_and_save(name, model, X_train, y_train, X_test, y_test):
    started_at = time.perf_counter()
    model.fit(X_train, y_train)
    # Generate and save charts
    save_feature_importance(model, name, CHARTS)

    probability = model.predict_proba(X_test)[:, 1]
    prediction = (probability >= XGBOOST_THRESHOLD).astype(int)
    save_roc_curve(y_test, probability, name, CHARTS)
    
    save_confusion_matrix(y_test, prediction, name, CHARTS)

    scores = [pd_to_score(value) for value in probability]
    grades_series = pd.Series([score_to_grade(score) for score in scores])
    save_grade_distribution(grades_series, name, CHARTS)

    roc_auc = roc_auc_score(y_test, probability)
    
    metrics = {
        "roc_auc": roc_auc,
        "accuracy": accuracy_score(y_test, prediction),
        "balanced_accuracy": balanced_accuracy_score(y_test, prediction),
        "precision": precision_score(y_test, prediction, zero_division=0),
        "recall": recall_score(y_test, prediction, zero_division=0),
        "f1": f1_score(y_test, prediction, zero_division=0),
    }
    print(f"\n--- {name} ---")
    print(f"Threshold XGBoost: {XGBOOST_THRESHOLD:.2f}")
    print(f"ROC-AUC: {roc_auc:.4f}")
    print(classification_report(y_test, prediction, target_names=["Non-default", "Default"]))
    scores = [pd_to_score(value) for value in probability]
    print(f"Credit score range: {min(scores)} - {max(scores)}")
    print(f"Grade distribution: {pd.Series([score_to_grade(score) for score in scores]).value_counts().to_dict()}")
    joblib.dump(model, MODELS / "model.joblib")
    with open(MODELS / "training_metadata.json", "w", encoding="utf-8") as file:
        json.dump(
            {
                "model_name": name,
                "target": TARGET,
                "threshold": XGBOOST_THRESHOLD,
                "metrics": metrics,
                "train_samples": len(X_train),
                "test_samples": len(X_test),
                "elapsed_seconds": time.perf_counter() - started_at,
                "trained_at_utc": datetime.now(timezone.utc).isoformat(),
            },
            file,
            ensure_ascii=False,
            indent=2,
        )


def main():
    X_train, X_test, y_train, y_test, encoder, rate_median = prepare_data()
    MODELS.mkdir(parents=True, exist_ok=True)
    joblib.dump(encoder, MODELS / "ohe_encoder.joblib")
    with open(MODELS / "preprocessing_metadata.json", "w", encoding="utf-8") as file:
        json.dump(
            {
                "version": "credit_risk_dataset_v1",
                "target": TARGET,
                "positive_class": 1,
                "negative_class": 0,
                "api_input_features": API_INPUT_FEATURES,
                "numeric_features": NUMERIC_FEATURES,
                "categorical_features": OHE_COLUMNS,
                "processed_feature_names": list(X_train.columns),
                "feature_names": list(X_train.columns),
                "missing_value_strategy": {
                    "loan_int_rate": "median",
                    "rate_median": rate_median,
                },
                "encoding": {
                    "method": "OneHotEncoder",
                    "drop": "first",
                    "handle_unknown": "ignore",
                },
                "threshold": {"value": XGBOOST_THRESHOLD},
                "xgboost_threshold": XGBOOST_THRESHOLD,
            },
            file,
            ensure_ascii=False,
            indent=2,
        )
    train_and_save(
        "xgboost",
        xgb.XGBClassifier(
            n_estimators=250,
            max_depth=5,
            learning_rate=0.05,
            subsample=0.8,
            colsample_bytree=0.8,
            objective="binary:logistic",
            eval_metric="logloss",
            random_state=42,
        ),
        X_train,
        y_train,
        X_test,
        y_test,
    )
    print("\nDa luu model XGBoost trong models/model.joblib.")


if __name__ == "__main__":
    main()