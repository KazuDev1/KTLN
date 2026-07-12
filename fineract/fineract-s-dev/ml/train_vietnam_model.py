"""
Vietnam Credit Scoring Model Training Script
Trains Random Forest and Gradient Boosting classifiers on P2P lending data
"""

import pandas as pd
import numpy as np
import warnings
import os
import joblib
warnings.filterwarnings('ignore')

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
from sklearn.metrics import classification_report, roc_auc_score

def train_vietnam_model():
    print('🚀 Vietnam Credit Scoring Model Training')
    print('=' * 50)

    # Load data
    DATA_PATH = 'zoo/data/p2p/accepted_2007_to_2018Q4.csv'
    df_raw = pd.read_csv(DATA_PATH, nrows=100000)
    print(f'✅ Loaded {len(df_raw):,} rows')

    # Selected columns for Vietnam context
    SELECTED_COLUMNS = [
        'loan_amnt', 'term', 'annual_inc', 'emp_length', 'home_ownership', 
        'purpose', 'dti', 'delinq_2yrs', 'verification_status', 'open_acc', 
        'pub_rec', 'revol_util', 'total_acc', 'inq_last_6mths',
        'int_rate', 'installment', 'revol_bal', 'mort_acc', 'acc_open_past_24mths',
        'pct_tl_nvr_dlq', 'num_accts_ever_120_pd', 'tot_cur_bal', 
        'total_rev_hi_lim', 'collections_12_mths_ex_med'
    ]
    TARGET = 'loan_status'

    # Filter data
    df = df_raw[SELECTED_COLUMNS + [TARGET]].copy()
    df_filtered = df[df[TARGET].isin(['Fully Paid', 'Charged Off'])].copy()
    df_filtered['target'] = (df_filtered[TARGET] == 'Fully Paid').astype(int)

    good_count = (df_filtered['target'] == 1).sum()
    bad_count = (df_filtered['target'] == 0).sum()
    print(f'✅ Filtered to {len(df_filtered):,} rows (Fully Paid + Charged Off)')
    print(f'   Good: {good_count:,} ({good_count/len(df_filtered)*100:.1f}%)')
    print(f'   Bad:  {bad_count:,} ({bad_count/len(df_filtered)*100:.1f}%)')

    # Preprocessing
    df_model = df_filtered.drop(columns=[TARGET])
    numeric_cols = df_model.select_dtypes(include=[np.number]).columns.tolist()
    numeric_cols.remove('target')
    categorical_cols = df_model.select_dtypes(include=['object']).columns.tolist()

    # Fill missing values
    RECOMMENDED_DEFAULTS = {
        'emp_length': '< 1 year',
        'home_ownership': 'RENT'
    }
    for col, default in RECOMMENDED_DEFAULTS.items():
        if col in df_model.columns:
            df_model[col] = df_model[col].fillna(default)

    for col in numeric_cols:
        df_model[col] = df_model[col].fillna(df_model[col].median())

    # Encode categoricals
    label_encoders = {}
    for col in categorical_cols:
        le = LabelEncoder()
        df_model[col] = le.fit_transform(df_model[col].astype(str))
        label_encoders[col] = le

    print(f'✅ Encoded {len(categorical_cols)} categorical columns: {categorical_cols}')

    # Split data
    X = df_model.drop(columns=['target'])
    y = df_model['target']
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    # Scale numeric features
    scaler = StandardScaler()
    X_train_scaled = X_train.copy()
    X_test_scaled = X_test.copy()
    X_train_scaled[numeric_cols] = scaler.fit_transform(X_train[numeric_cols])
    X_test_scaled[numeric_cols] = scaler.transform(X_test[numeric_cols])

    numeric_stats = {}
    for i, col in enumerate(numeric_cols):
        numeric_stats[col] = {'mean': scaler.mean_[i], 'std': scaler.scale_[i]}

    print(f'✅ Split: Train={len(X_train):,}, Test={len(X_test):,}')

    # Train Random Forest
    print('\n🌲 Training Random Forest...')
    rf_model = RandomForestClassifier(
        n_estimators=100, max_depth=10, 
        min_samples_split=10, min_samples_leaf=5, 
        random_state=42, n_jobs=-1
    )
    rf_model.fit(X_train_scaled, y_train)
    y_prob_rf = rf_model.predict_proba(X_test_scaled)[:, 1]
    roc_auc_rf = roc_auc_score(y_test, y_prob_rf)
    print(f'   ROC-AUC: {roc_auc_rf:.4f}')

    # Train Gradient Boosting
    print('\n🚀 Training Gradient Boosting...')
    gb_model = GradientBoostingClassifier(
        n_estimators=100, max_depth=5, learning_rate=0.1,
        min_samples_split=10, min_samples_leaf=5, random_state=42
    )
    gb_model.fit(X_train_scaled, y_train)
    y_prob_gb = gb_model.predict_proba(X_test_scaled)[:, 1]
    roc_auc_gb = roc_auc_score(y_test, y_prob_gb)
    print(f'   ROC-AUC: {roc_auc_gb:.4f}')

    # Save models and artifacts
    OUTPUT_DIR = 'zoo/models/vietnam'
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    joblib.dump(rf_model, f'{OUTPUT_DIR}/rf_classifier_vietnam.joblib')
    joblib.dump(gb_model, f'{OUTPUT_DIR}/gb_classifier_vietnam.joblib')
    joblib.dump(label_encoders, f'{OUTPUT_DIR}/label_encoders_vietnam.joblib')
    joblib.dump(categorical_cols, f'{OUTPUT_DIR}/categorical_vietnam.joblib')
    joblib.dump(X.columns.tolist(), f'{OUTPUT_DIR}/columns_vietnam.joblib')
    joblib.dump(numeric_stats, f'{OUTPUT_DIR}/numeric_stats_vietnam.joblib')

    print('\n✅ Saved to zoo/models/vietnam/:')
    for f in os.listdir(OUTPUT_DIR):
        if f.endswith('.joblib'):
            size = os.path.getsize(f'{OUTPUT_DIR}/{f}') / 1024
            print(f'   📄 {f} ({size:.1f} KB)')

    # Feature importance
    print('\n📊 Top 10 Feature Importance (Random Forest):')
    feature_importance = pd.DataFrame({
        'Feature': X.columns,
        'Importance': rf_model.feature_importances_
    }).sort_values('Importance', ascending=False)
    print(feature_importance.head(10).to_string(index=False))

    print('\n🎉 TRAINING COMPLETE!')
    best_model = 'Random Forest' if roc_auc_rf >= roc_auc_gb else 'Gradient Boosting'
    print(f'   Best Model: {best_model}')
    
    return rf_model, gb_model, roc_auc_rf, roc_auc_gb


if __name__ == '__main__':
    train_vietnam_model()
