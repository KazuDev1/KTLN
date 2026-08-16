"""Offline data preparation for analysis only.

This script intentionally does not write runtime ``models/`` artifacts. Only
``train.py`` may create the model, encoder and deployable metadata together.
"""

import json
from pathlib import Path

import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder

try:
    from .preprocessing_contract import OHE_COLUMNS, build_preprocessing_metadata
except ImportError:
    from preprocessing_contract import OHE_COLUMNS, build_preprocessing_metadata

ROOT = Path(__file__).resolve().parents[1]


def prepare_raw_data(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df = df[(df["person_emp_length"] <= 60) & (df["person_age"] <= 100)]
    df["cb_person_default_on_file"] = df["cb_person_default_on_file"].map({"N": 0, "Y": 1})
    df["loan_status"] = pd.to_numeric(df["loan_status"], errors="coerce")
    return df.dropna(subset=["loan_status"])


def load_raw_data() -> pd.DataFrame:
    return prepare_raw_data(pd.read_csv(ROOT / "data" / "raw" / "credit_risk_dataset.csv"))


def fit_transform(train_df: pd.DataFrame, test_df: pd.DataFrame):
    x_train = train_df.drop(columns=["loan_status", "loan_grade"], errors="ignore").copy()
    x_test = test_df.drop(columns=["loan_status", "loan_grade"], errors="ignore").copy()
    y_train = train_df["loan_status"].astype(int)
    y_test = test_df["loan_status"].astype(int)

    rate_median = float(x_train["loan_int_rate"].median())
    x_train["loan_int_rate"] = x_train["loan_int_rate"].fillna(rate_median)
    x_test["loan_int_rate"] = x_test["loan_int_rate"].fillna(rate_median)

    ohe = OneHotEncoder(drop="first", sparse_output=False, handle_unknown="ignore")
    ohe.fit(x_train[OHE_COLUMNS])
    encoded_train = pd.DataFrame(
        ohe.transform(x_train[OHE_COLUMNS]),
        columns=ohe.get_feature_names_out(OHE_COLUMNS),
        index=x_train.index,
    )
    encoded_test = pd.DataFrame(
        ohe.transform(x_test[OHE_COLUMNS]),
        columns=ohe.get_feature_names_out(OHE_COLUMNS),
        index=x_test.index,
    )
    x_train_final = pd.concat([x_train.drop(columns=OHE_COLUMNS), encoded_train], axis=1)
    x_test_final = pd.concat([x_test.drop(columns=OHE_COLUMNS), encoded_test], axis=1)
    return x_train_final, x_test_final, y_train, y_test, ohe, rate_median


def main() -> None:
    df = load_raw_data()
    train_df, test_df = train_test_split(
        df, test_size=0.2, random_state=42, stratify=df["loan_status"]
    )
    x_train, x_test, y_train, y_test, _, rate_median = fit_transform(train_df, test_df)

    processed_dir = ROOT / "data" / "processed"
    processed_dir.mkdir(parents=True, exist_ok=True)
    train_export = x_train.copy()
    train_export["loan_status"] = y_train
    test_export = x_test.copy()
    test_export["loan_status"] = y_test
    train_export.to_csv(processed_dir / "credit_train_final.csv", index=False)
    test_export.to_csv(processed_dir / "credit_test_final.csv", index=False)
    (processed_dir / "preprocessing_metadata.json").write_text(
        json.dumps(
            build_preprocessing_metadata(
                feature_names=list(x_train.columns),
                rate_median=rate_median,
            ),
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print("Prepared analysis datasets in data/processed/. Run train.py for deployable artifacts.")


if __name__ == "__main__":
    main()
