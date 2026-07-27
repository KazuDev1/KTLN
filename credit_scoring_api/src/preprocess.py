import json
import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder

# 1. Đọc dữ liệu từ data/raw/
print("1. Đang đọc dữ liệu gốc...")
df = pd.read_csv("data/raw/credit_risk_dataset.csv")

# Quy đổi tiền tệ: 1 USD = 25,000 VNĐ
EXCHANGE_RATE = 25000
df["person_income"] = (df["person_income"] * EXCHANGE_RATE) / 12  # VNĐ/tháng
df["loan_amnt"] = df["loan_amnt"] * EXCHANGE_RATE  # VNĐ

# 2. Lọc Outlier
df = df[df["person_emp_length"] <= 60]
if "person_age" in df.columns:
    df = df[df["person_age"] <= 100]

# 3. Encodes Label & Binary
grade_mapping = {"A": 0, "B": 1, "C": 2, "D": 3, "E": 4, "F": 5, "G": 6}
df["loan_grade"] = df["loan_grade"].map(grade_mapping)

if "platform_default_history" in df.columns:
    default_mapping = {"N": 0, "Y": 1}
    df["platform_default_history"] = df["platform_default_history"].map(
        default_mapping
    )

# 4. Split Train (70%) / Test (30%) & Drop loan_status
target_col = "loan_grade"
# THÊM 'loan_status' VÀO DANH SÁCH LOẠI BỎ (nếu cột tồn tại trong dataset)
cols_to_drop = [target_col]
if "loan_status" in df.columns:
    cols_to_drop.append("loan_status")

X = df.drop(columns=cols_to_drop)
y = df[target_col]

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.3, random_state=42, stratify=y
)

X_train, X_test = X_train.copy(), X_test.copy()

# 5. Missing Imputation (CHỈ XỬ LÝ RIÊNG CỘT loan_int_rate)
print("5. Điền giá trị khuyết cho cột loan_int_rate...")
train_temp = X_train.copy()
train_temp["loan_grade"] = y_train
# Tính median lãi suất theo từng loan_grade từ tập Train
grade_rate_medians = (
    train_temp.groupby("loan_grade")["loan_int_rate"].median().to_dict()
)

# Điền missing cho Train và Test dựa trên median của Train
X_train["loan_int_rate"] = X_train["loan_int_rate"].fillna(
    y_train.map(grade_rate_medians)
)
X_test["loan_int_rate"] = X_test["loan_int_rate"].fillna(
    y_test.map(grade_rate_medians)
)

# 6. One-Hot Encoding
ohe_cols = ["person_home_ownership", "loan_intent"]
ohe = OneHotEncoder(drop="first", sparse_output=False, handle_unknown="ignore")
ohe.fit(X_train[ohe_cols])

encoded_train = pd.DataFrame(
    ohe.transform(X_train[ohe_cols]),
    columns=ohe.get_feature_names_out(ohe_cols),
    index=X_train.index,
)
X_train_final = pd.concat(
    [X_train.drop(columns=ohe_cols), encoded_train], axis=1
)

encoded_test = pd.DataFrame(
    ohe.transform(X_test[ohe_cols]),
    columns=ohe.get_feature_names_out(ohe_cols),
    index=X_test.index,
)
X_test_final = pd.concat([X_test.drop(columns=ohe_cols), encoded_test], axis=1)

# 7. Xuất file ra data/processed/ và models/
train_export = X_train_final.copy()
train_export["loan_grade"] = y_train
test_export = X_test_final.copy()
test_export["loan_grade"] = y_test

train_export.to_csv("data/processed/credit_train_final.csv", index=False)
test_export.to_csv("data/processed/credit_test_final.csv", index=False)

joblib.dump(ohe, "models/ohe_encoder.joblib")

metadata = {
    "exchange_rate": EXCHANGE_RATE,
    "feature_names": list(X_train_final.columns),
    "grade_rate_medians": {
        int(k): float(v) for k, v in grade_rate_medians.items()
    },
    "grade_mapping_inv": {v: k for k, v in grade_mapping.items()},
}

with open("models/model_metadata.json", "w", encoding="utf-8") as f:
    json.dump(metadata, f, ensure_ascii=False, indent=4)

print(
    "-> Thành công! Đã xử lý xong dữ liệu và lưu vào data/processed/ & models/"
)