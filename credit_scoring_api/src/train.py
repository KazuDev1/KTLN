import json
import os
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
    average_precision_score,
    fbeta_score,
)
from scipy.stats import ks_2samp
from sklearn.model_selection import train_test_split

try:
    from .generate_charts import (
        save_confusion_matrix,
        save_feature_importance,
        save_grade_distribution,
        save_roc_curve,
    )
    from .preprocess import fit_transform, load_raw_data
    from .preprocessing_contract import (
        MODEL_VERSION,
        TARGET,
        XGBOOST_THRESHOLD,
        build_preprocessing_metadata,
        sha256_file,
    )
    from .utils import pd_to_score, score_to_grade
except ImportError:
    from generate_charts import (
        save_confusion_matrix,
        save_feature_importance,
        save_grade_distribution,
        save_roc_curve,
    )
    from preprocess import fit_transform, load_raw_data
    from preprocessing_contract import (
        MODEL_VERSION,
        TARGET,
        XGBOOST_THRESHOLD,
        build_preprocessing_metadata,
        sha256_file,
    )
    from utils import pd_to_score, score_to_grade

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "models"
# Generated charts are local training output. Keep the historical checked-in
# charts untouched so retraining does not create noisy binary source changes.
CHARTS = ROOT / "charts" / "generated"
RAW_DATASET = ROOT / "data" / "raw" / "credit_risk_dataset.csv"


def train_and_save(model, x_train, y_train, x_test, y_test):
    started_at = time.perf_counter()
    model.fit(x_train, y_train)
    generate_charts = os.getenv("GENERATE_TRAINING_CHARTS", "true").lower() == "true"
    if generate_charts:
        save_feature_importance(model, "xgboost", CHARTS)

    probability = model.predict_proba(x_test)[:, 1]
    prediction = (probability >= XGBOOST_THRESHOLD).astype(int)
    grades = pd.Series([score_to_grade(pd_to_score(value)) for value in probability])
    if generate_charts:
        save_roc_curve(y_test, probability, "xgboost", CHARTS)
        save_confusion_matrix(y_test, prediction, "xgboost", CHARTS)
        save_grade_distribution(grades, "xgboost", CHARTS)

    pos_probs = probability[y_test == 1]
    neg_probs = probability[y_test == 0]
    ks_stat = float(ks_2samp(pos_probs, neg_probs).statistic)

    metrics = {
        "roc_auc": roc_auc_score(y_test, probability),
        "average_precision": average_precision_score(y_test, probability), # PR AUC
        "ks_statistic": ks_stat,                                           # KS
        "accuracy": accuracy_score(y_test, prediction),
        "balanced_accuracy": balanced_accuracy_score(y_test, prediction),
        "precision": precision_score(y_test, prediction, zero_division=0),
        "recall": recall_score(y_test, prediction, zero_division=0),
        "f1": f1_score(y_test, prediction, zero_division=0),
        "f2": fbeta_score(y_test, prediction, beta=2, zero_division=0),    # F2
    }
    print(f"ROC-AUC: {metrics['roc_auc']:.5f}")
    print(f"PR AUC (Average Precision): {metrics['average_precision']:.5f}")
    print(f"KS Statistic: {metrics['ks_statistic']:.5f}")
    print(f"F2-Score: {metrics['f2']:.5f}")
    print(classification_report(y_test, prediction, target_names=["Non-default", "Default"], digits=5))
    joblib.dump(model, MODELS / "model.joblib")
    training_metadata = {
        "model_name": "xgboost",
        "model_version": MODEL_VERSION,
        "target": TARGET,
        "threshold": XGBOOST_THRESHOLD,
        "metrics": metrics,
        "train_samples": len(x_train),
        "test_samples": len(x_test),
        "elapsed_seconds": time.perf_counter() - started_at,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset_sha256": sha256_file(RAW_DATASET),
    }
    (MODELS / "training_metadata.json").write_text(
        json.dumps(training_metadata, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return training_metadata


def main() -> None:
    df = load_raw_data()
    train_df, test_df = train_test_split(
        df, test_size=0.2, random_state=42, stratify=df["loan_status"]
    )
    x_train, x_test, y_train, y_test, encoder, rate_median = fit_transform(train_df, test_df)
    MODELS.mkdir(parents=True, exist_ok=True)
    CHARTS.mkdir(parents=True, exist_ok=True)
    joblib.dump(encoder, MODELS / "ohe_encoder.joblib")

    training_metadata = train_and_save(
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
        x_train,
        y_train,
        x_test,
        y_test,
    )
    checksums = {
        "model.joblib": sha256_file(MODELS / "model.joblib"),
        "ohe_encoder.joblib": sha256_file(MODELS / "ohe_encoder.joblib"),
    }
    metadata = build_preprocessing_metadata(
        feature_names=list(x_train.columns),
        rate_median=rate_median,
        dataset_sha256=training_metadata["dataset_sha256"],
        artifact_checksums=checksums,
    )
    (MODELS / "preprocessing_metadata.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print("Saved model, encoder, training metadata and canonical preprocessing metadata in models/.")


if __name__ == "__main__":
    main()
