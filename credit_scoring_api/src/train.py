import pandas as pd
import numpy as np
import xgboost as xgb
import joblib
from sklearn.metrics import classification_report, confusion_matrix

print("1. Đang tải dữ liệu huấn luyện...")
train_df = pd.read_csv('data/processed/credit_train_final.csv')
test_df = pd.read_csv('data/processed/credit_test_final.csv')

X_train = train_df.drop(columns=['loan_grade'])
y_train = train_df['loan_grade']

X_test = test_df.drop(columns=['loan_grade'])
y_test = test_df['loan_grade']

print("2. Huấn luyện mô hình XGBoost Classifier...")
# Cấu hình XGBoost cho bài toán Multiclass (7 lớp: 0 -> 6)
model = xgb.XGBClassifier(
    objective='multi:softprob',
    num_class=7,
    n_estimators=150,
    learning_rate=0.08,
    max_depth=6,
    random_state=42,
    eval_metric='mlogloss'
)

model.fit(X_train, y_train)

print("3. Đánh giá mô hình trên tập Test:")
y_pred = model.predict(X_test)

print("\n--- CLASSIFICATION REPORT ---")
print(classification_report(y_test, y_pred, target_names=['Grade A', 'Grade B', 'Grade C', 'Grade D', 'Grade E', 'Grade F', 'Grade G']))

print("--- CONFUSION MATRIX ---")
print(confusion_matrix(y_test, y_pred))

# 4. Lưu mô hình vào thư mục models/
model.save_model('models/xgb_credit_model.json')
print("\n-> Đã lưu mô hình thành công vào 'models/xgb_credit_model.json'!")