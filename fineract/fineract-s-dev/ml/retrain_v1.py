#
# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.
#

"""
Retrain Credit Risk Models (Version 0.0.1)
Fixes compatibility issues with scikit-learn/joblib versions.
"""

import os
import sys
import joblib
import logging
import numpy as np
import pandas as pd
import random
from sklearn.preprocessing import LabelEncoder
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
model_version = "0.0.1"
dataset_name = "german"

# Paths
MODEL_DIR = f"zoo/models/{dataset_name}"
os.makedirs(MODEL_DIR, exist_ok=True)

# ═══════════════════════════════════════════════════════════════
# PREPROCESSING FUNCTION
# ═══════════════════════════════════════════════════════════════

def preprocess_data(data, test_size=0.20):
    """
    Preprocess dataset (Original logic for v0.0.1)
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
    
    # Encode categorical columns
    label_encoders = {}
    for category in categorical:
        le = LabelEncoder()
        data[category] = le.fit_transform(data[category])
        label_encoders[category] = le
    
    # Normalize numeric columns and save mean/std for prediction
    numeric_stats = {}  # Store mean and std for each numeric column
    for col in data.columns:
        if col not in categorical and col != 'risk':
            col_data = data[col].astype('float')
            col_mean = np.mean(col_data)
            col_std = np.std(col_data)
            numeric_stats[col] = {'mean': col_mean, 'std': col_std}
            data[col] = (col_data - col_mean) / col_std
    
    # Split data
    target_col = 'risk'
    x = data.drop(columns=target_col, axis=1)
    
    # Encode target variable (risk: good=1, bad=0)
    le_target = LabelEncoder()
    y = le_target.fit_transform(data[target_col])
    label_encoders['risk'] = le_target
    
    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=test_size, random_state=random_state
    )
    
    # Luu columns KHONG bao gom risk
    feature_columns = [c for c in x.columns]
    
    return x_train, x_test, y_train, y_test, categorical, label_encoders, feature_columns, numeric_stats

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
    log.info("🚀 RETRAIN MODELS (Version 0.0.1)")
    log.info("="*70)
    
    # Load German dataset
    log.info(f"\n📂 Loading {dataset_name} dataset...")
    german = pd.read_csv(f'zoo/data/{dataset_name}.csv', index_col=0)
    log.info(f"✓ Loaded {len(german)} records")
    
    # Preprocess
    log.info("\n🔄 Preprocessing data...")
    x_train, x_test, y_train, y_test, categorical, label_encoders, columns, numeric_stats = \
        preprocess_data(german, test_size)
    log.info(f"✓ Train: {len(x_train)}, Test: {len(x_test)}")
    log.info(f"✓ Features: {len(x_train.columns)} columns")
    
    # Train models
    log.info("\n" + "="*70)
    log.info("🤖 TRAINING MODELS")
    log.info("="*70)
    
    models = {
        'rf_classifier': RFModel(),
        'svc_classifier': SVCModel(),
        'mlp_classifier': MLPModel(),
        'gb_classifier': GBModel()
    }
    
    results = {}
    
    for name, model in models.items():
        log.info(f"\n🔹 Training {name}...")
        model.train(x_train, y_train)
        metrics = model.metrics(x_test, y_test)
        results[name] = metrics
        
        log.info(f"  ✓ Accuracy: {metrics['accuracy']:.4f}")
        log.info(f"  ✓ F1 Score: {metrics['f1_score']:.4f}")
    
    # Save models
    log.info("\n" + "="*70)
    log.info("💾 SAVING MODELS (Version 0.0.1)")
    log.info("="*70)
    
    joblib.dump(categorical, f"{MODEL_DIR}/categorical.joblib", compress=True)
    joblib.dump(label_encoders, f"{MODEL_DIR}/label_encoders.joblib", compress=True)
    joblib.dump(columns, f"{MODEL_DIR}/columns.joblib", compress=True)
    joblib.dump(numeric_stats, f"{MODEL_DIR}/numeric_stats.joblib", compress=True)
    log.info(f"  ✓ Saved numeric_stats.joblib with stats for {len(numeric_stats)} columns")
    
    for name, model in models.items():
        filename = f"{MODEL_DIR}/{name}.joblib"
        joblib.dump(model.model, filename, compress=True)
        log.info(f"  ✓ Saved {filename}")
    
    log.info("\n" + "="*70)
    log.info("✅ DONE")

if __name__ == "__main__":
    main()
