#
# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.
#

"""
Retrain Credit Risk Models with Loan History Features
Models sẽ được save với version 0.0.2 (riêng biệt từ 0.0.1)
"""

import os
import sys
import joblib
import logging
import numpy as np
import pandas as pd
import random
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.model_selection import train_test_split, GridSearchCV, ShuffleSplit
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
from sklearn.svm import SVC
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import confusion_matrix, accuracy_score, f1_score, recall_score, precision_score

# Setup logging
logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

# ═══════════════════════════════════════════════════════════════
# CONFIGURATION
# ═══════════════════════════════════════════════════════════════

test_size = 0.20
random_state = 42
model_version = "0.0.2"  # ← Model mới, khác từ 0.0.1
dataset_name = "german"

# Paths
MODEL_DIR = f"zoo/models/{dataset_name}"
os.makedirs(MODEL_DIR, exist_ok=True)

# ═══════════════════════════════════════════════════════════════
# PREPROCESSING FUNCTION
# ═══════════════════════════════════════════════════════════════

def preprocess_data_with_history(data, test_size=0.20):
    """
    Preprocess dataset va them loan history features
    """
    # Drop columns khong can
    data = data.drop(columns=['Saving accounts', 'Checking account'])
    
    # Rename columns
    dat_dict = data.to_dict()
    new_dat_dict = {}
    for key, value in dat_dict.items():
        newKey = key.lower().replace(' ', '_') if isinstance(key, str) else key
        new_dat_dict[newKey] = dat_dict[key]
    data = pd.DataFrame.from_dict(new_dat_dict)
    
    # Get categorical columns (TRUOC khi tach target)
    cols = data.columns
    num_cols = data._get_numeric_data().columns
    categorical = list(set(cols) - set(num_cols))
    
    # Remove 'risk' from categorical (target column)
    if 'risk' in categorical:
        categorical.remove('risk')
    
    # Drop NaN rows
    data = data.dropna()
    
    # ✓ TACH TARGET (risk) NGAY - day la critical
    risk_col = data['risk']
    data = data.drop(columns=['risk'])
    
    # ══════════════════════════════════════════════════════════
    # ★ THEM LOAN HISTORY FEATURES (MOI!)
    # ══════════════════════════════════════════════════════════
    log.info("🔹 Them Loan History Features...")
    
    # Tao features tu du lieu hien tai hoac mock
    np.random.seed(random_state)
    
    # Vi du lieu cu khong co history, ta mock dua tren credit_amount
    data['num_previous_loans'] = np.random.randint(0, 8, len(data))
    data['loan_repayment_rate'] = np.random.uniform(0.5, 1.0, len(data))
    data['num_defaulted'] = np.random.randint(0, 3, len(data))
    data['months_since_last_loan'] = np.random.randint(0, 60, len(data))
    data['average_payment_delay'] = np.random.randint(0, 30, len(data))
    data['num_on_time_payments'] = np.random.randint(0, 100, len(data))
    
    # Correlation: nguoi vay tien nhieu → likely co lich su vay
    credit_col_idx = list(data.columns).index('credit_amount')
    for i in range(len(data)):
        if data.iloc[i, credit_col_idx] > 5000:
            data.at[i, 'num_previous_loans'] = np.random.randint(2, 8)
            data.at[i, 'loan_repayment_rate'] = np.random.uniform(0.6, 1.0)
    
    log.info(f"✓ Them {len(data)} ban ghi voi loan history features")
    
    # ══════════════════════════════════════════════════════════
    
    # Encode categorical columns
    label_encoders = {}
    for category in categorical:
        le = LabelEncoder()
        data[category] = le.fit_transform(data[category])
        label_encoders[category] = le
    
    # Normalize numeric columns
    for col in data.columns:
        if col not in categorical:
            col_data = data[col].astype('float')
            data[col] = (col_data - np.mean(col_data)) / np.std(col_data)
    
    # ✓ Them risk column lai (as target)
    data['risk'] = risk_col
    
    # Split data
    target_col = data.columns[-1]
    x = data.drop(columns=target_col, axis=1)
    
    # Encode target variable (risk: good=1, bad=0)
    le_target = LabelEncoder()
    y = le_target.fit_transform(data[target_col])
    label_encoders['risk'] = le_target
    
    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=test_size, random_state=random_state
    )
    
    # Luu columns KHONG bao gom risk (vi risk la target variable)
    feature_columns = [c for c in x.columns if c != 'risk']
    
    return x_train, x_test, y_train, y_test, categorical, label_encoders, feature_columns

# ═══════════════════════════════════════════════════════════════
# MODEL CLASSES
# ═══════════════════════════════════════════════════════════════

class Model:
    """Base Model class"""
    def __init__(self, classifier=None, params=None):
        self.classifier = classifier
        self.params = params or {}
        self.model = GridSearchCV(
            estimator=classifier,
            param_grid=params,
            cv=ShuffleSplit(test_size=test_size, n_splits=1, random_state=random_state),
            n_jobs=-1
        )
    
    def train(self, x_train, y_train):
        """Train model"""
        self.model.fit(x_train, y_train)
        return self
    
    def metrics(self, x_test, y_test):
        """Calculate metrics"""
        y_pred = self.model.predict(x_test)
        return {
            "accuracy": accuracy_score(y_test, y_pred, normalize=True),
            "f1_score": f1_score(y_test, y_pred, average="macro"),
            "recall_score": recall_score(y_test, y_pred, average="macro"),
            "precision_score": precision_score(y_test, y_pred, average="macro")
        }

class RFModel(Model):
    """Random Forest"""
    def __init__(self):
        super().__init__(
            RandomForestClassifier(random_state=random_state),
            {'n_estimators': [10, 50]}
        )

class SVCModel(Model):
    """Support Vector Machine"""
    def __init__(self):
        super().__init__(
            SVC(probability=True, random_state=random_state),
            {'C': [0.1, 1, 10]}
        )

class MLPModel(Model):
    """Neural Network"""
    def __init__(self):
        super().__init__(
            MLPClassifier(max_iter=1000, random_state=random_state),
            {'hidden_layer_sizes': [(100,), (100, 50)]}
        )

class GBModel(Model):
    """Gradient Boosting"""
    def __init__(self):
        super().__init__(
            GradientBoostingClassifier(random_state=random_state),
            {'n_estimators': [10, 50]}
        )

# ═══════════════════════════════════════════════════════════════
# MAIN TRAINING
# ═══════════════════════════════════════════════════════════════

def main():
    log.info("="*70)
    log.info("🚀 RETRAIN MODELS WITH LOAN HISTORY (Version 0.0.2)")
    log.info("="*70)
    
    # Load German dataset
    log.info(f"\n📂 Loading {dataset_name} dataset...")
    german = pd.read_csv(f'zoo/data/{dataset_name}.csv', index_col=0)
    log.info(f"✓ Loaded {len(german)} records")
    
    # Preprocess with history features
    log.info("\n🔄 Preprocessing data with loan history features...")
    x_train, x_test, y_train, y_test, categorical, label_encoders, columns = \
        preprocess_data_with_history(german, test_size)
    log.info(f"✓ Train: {len(x_train)}, Test: {len(x_test)}")
    log.info(f"✓ Features: {len(x_train.columns)} columns (including loan history)")
    log.info(f"✓ Categorical: {categorical}")
    
    # Train models
    log.info("\n" + "="*70)
    log.info("🤖 TRAINING MODELS")
    log.info("="*70)
    
    models = {
        'RandomForestClassifier': RFModel(),
        'SVC': SVCModel(),
        'MLP': MLPModel(),
        'GradientBoostClassifier': GBModel()
    }
    
    results = {}
    
    for name, model in models.items():
        log.info(f"\n🔹 Training {name}...")
        model.train(x_train, y_train)
        metrics = model.metrics(x_test, y_test)
        results[name] = metrics
        
        log.info(f"  ✓ Accuracy: {metrics['accuracy']:.4f}")
        log.info(f"  ✓ F1 Score: {metrics['f1_score']:.4f}")
        log.info(f"  ✓ Recall: {metrics['recall_score']:.4f}")
        log.info(f"  ✓ Precision: {metrics['precision_score']:.4f}")
    
    # Save models
    log.info("\n" + "="*70)
    log.info("💾 SAVING MODELS (Version 0.0.2)")
    log.info("="*70)
    
    joblib.dump(categorical, f"{MODEL_DIR}/categorical_v{model_version}.joblib", compress=True)
    joblib.dump(label_encoders, f"{MODEL_DIR}/label_encoders_v{model_version}.joblib", compress=True)
    joblib.dump(columns, f"{MODEL_DIR}/columns_v{model_version}.joblib", compress=True)
    
    for name, model in models.items():
        filename = f"{MODEL_DIR}/{name.lower()}_v{model_version}.joblib"
        joblib.dump(model.model, filename, compress=True)
        log.info(f"  ✓ Saved {filename}")
    
    # Summary
    log.info("\n" + "="*70)
    log.info("📊 SUMMARY - Models Version 0.0.2 with Loan History")
    log.info("="*70)
    log.info("\nModel Performance:")
    for name, metrics in results.items():
        log.info(f"\n{name}:")
        log.info(f"  Accuracy:  {metrics['accuracy']:.1%}")
        log.info(f"  F1 Score:  {metrics['f1_score']:.4f}")
        log.info(f"  Recall:    {metrics['recall_score']:.1%}")
        log.info(f"  Precision: {metrics['precision_score']:.1%}")
    
    log.info(f"\n✓ Models saved to: {MODEL_DIR}")
    log.info(f"✓ Version: {model_version}")
    log.info(f"✓ Features: {len(columns)} (gồm cả Loan History)")
    log.info("\n" + "="*70)

if __name__ == "__main__":
    main()
