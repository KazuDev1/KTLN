#
# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements. See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership. The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License. You may obtain a copy of the License at
#
# http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied. See the License for the
# specific language governing permissions and limitations
# under the License.
#

"""
Vietnam Credit Scoring Classifiers

Classifiers trained on P2P lending data with features suitable for Vietnam context.
24 features including loan amount, income, employment, and credit history.
"""

from typing import Any, Dict
import joblib
import logging
import pandas as pd
import numpy as np
from django.core.exceptions import BadRequest
import warnings

log = logging.getLogger(__name__)


class VietnamClassifier:
    """
    Base classifier for Vietnam Credit Scoring.
    
    Features (24 total):
    - Required: loan_amnt, annual_inc, dti, purpose
    - Recommended: term, emp_length, home_ownership, delinq_2yrs, verification_status
    - Optional: int_rate, installment, open_acc, pub_rec, revol_util, total_acc,
                inq_last_6mths, revol_bal, mort_acc, acc_open_past_24mths,
                pct_tl_nvr_dlq, num_accts_ever_120_pd, tot_cur_bal,
                total_rev_hi_lim, collections_12_mths_ex_med
    """
    
    REQUIRED_FIELDS = ['loan_amnt', 'annual_inc', 'dti', 'purpose']
    
    RECOMMENDED_DEFAULTS = {
        'term': ' 36 months',
        'emp_length': '< 1 year',
        'home_ownership': 'RENT',
        'delinq_2yrs': 0,
        'verification_status': 'Not Verified'
    }
    
    OPTIONAL_DEFAULTS = {
        'int_rate': 12.0,
        'installment': 0,
        'open_acc': 5,
        'pub_rec': 0,
        'revol_util': 30.0,
        'total_acc': 10,
        'inq_last_6mths': 1,
        'revol_bal': 0,
        'mort_acc': 0,
        'acc_open_past_24mths': 2,
        'pct_tl_nvr_dlq': 95.0,
        'num_accts_ever_120_pd': 0,
        'tot_cur_bal': 0,
        'total_rev_hi_lim': 0,
        'collections_12_mths_ex_med': 0
    }
    
    def __init__(self, model_path=None, label_encoders_path=None):
        self.model_path = model_path
        self.label_encoders_path = label_encoders_path or 'zoo/models/vietnam/label_encoders_vietnam.joblib'
        self._model = None
        self._label_encoders = None
        self._columns = None
        self._categorical = None
        self._numeric_stats = None
    
    @property
    def model(self):
        if self._model is None and self.model_path:
            try:
                with warnings.catch_warnings():
                    warnings.filterwarnings('ignore')
                    self._model = joblib.load(self.model_path)
            except Exception as e:
                log.error(f"Could not load model from {self.model_path}: {e}")
                return None
        return self._model
    
    @property
    def label_encoders(self):
        if self._label_encoders is None:
            try:
                with warnings.catch_warnings():
                    warnings.filterwarnings('ignore')
                    self._label_encoders = joblib.load(self.label_encoders_path)
            except Exception as e:
                log.error(f"Could not load label encoders: {e}")
                return {}
        return self._label_encoders
    
    @property
    def columns(self):
        if self._columns is None:
            try:
                self._columns = joblib.load('zoo/models/vietnam/columns_vietnam.joblib')
            except Exception as e:
                log.warning(f"Could not load columns: {e}")
                self._columns = []
        return self._columns
    
    @property
    def categorical(self):
        if self._categorical is None:
            try:
                self._categorical = joblib.load('zoo/models/vietnam/categorical_vietnam.joblib')
            except Exception as e:
                log.warning(f"Could not load categorical: {e}")
                self._categorical = []
        return self._categorical
    
    @property
    def numeric_stats(self):
        if self._numeric_stats is None:
            try:
                self._numeric_stats = joblib.load('zoo/models/vietnam/numeric_stats_vietnam.joblib')
            except Exception as e:
                log.warning(f"Could not load numeric_stats: {e}")
                self._numeric_stats = {}
        return self._numeric_stats
    
    def validate_input(self, data: Dict[str, Any]) -> bool:
        """Validate that required fields are present"""
        missing = []
        for field in self.REQUIRED_FIELDS:
            if field not in data or data[field] is None:
                missing.append(field)
        
        if missing:
            raise BadRequest(f"Missing required fields: {', '.join(missing)}")
        return True
    
    def preprocessing(self, data: Dict[str, Any]) -> pd.DataFrame:
        """
        Preprocess input data for prediction.
        - Fills missing values with defaults
        - Encodes categorical variables
        - Scales numeric variables
        """
        # Validate required fields
        self.validate_input(data)
        
        # Create DataFrame
        input_data = {}
        
        # Process all columns
        for col in self.columns:
            if col in data:
                input_data[col] = data[col]
            elif col in self.RECOMMENDED_DEFAULTS:
                input_data[col] = self.RECOMMENDED_DEFAULTS[col]
                log.info(f"Using default for {col}: {input_data[col]}")
            elif col in self.OPTIONAL_DEFAULTS:
                input_data[col] = self.OPTIONAL_DEFAULTS[col]
                log.info(f"Using default for {col}: {input_data[col]}")
            else:
                input_data[col] = 0
                log.warning(f"No default for {col}, using 0")
        
        df = pd.DataFrame([input_data])
        
        # Encode categorical columns
        le = self.label_encoders
        for col in self.categorical:
            if col in df.columns and col in le:
                try:
                    df[col] = le[col].transform(df[col].astype(str))
                except ValueError as e:
                    # Handle unseen category
                    log.warning(f"Unseen category for {col}: {df[col].values[0]}, using 0")
                    df[col] = 0
        
        # Scale numeric columns
        numeric_stats = self.numeric_stats
        for col, stats in numeric_stats.items():
            if col in df.columns:
                mean_val = stats['mean']
                std_val = stats['std']
                if std_val > 0:
                    df[col] = (df[col].astype(float) - mean_val) / std_val
        
        # Ensure column order matches training
        df = df[self.columns]
        
        return df
    
    def predict(self, data: pd.DataFrame):
        """Run prediction on preprocessed data"""
        return self.model.predict_proba(data)
    
    def postprocessing(self, prediction) -> Dict[str, Any]:
        """Convert prediction to response format"""
        prob_bad = prediction[0]
        prob_good = prediction[1]
        
        if prob_good > 0.7:
            label = "good"
            color = "#2ecc71"  # Green
        elif prob_good > 0.5:
            label = "moderate"
            color = "#f39c12"  # Orange
        else:
            label = "bad"
            color = "#e74c3c"  # Red
        
        return {
            "probability": float(prob_good),
            "probability_bad": float(prob_bad),
            "label": label,
            "color": color,
            "method": self.__class__.__name__
        }
    
    def compute_prediction(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Full prediction pipeline"""
        try:
            input_data = self.preprocessing(data)
            log.info(f"Preprocessed data shape: {input_data.shape}")
            
            if input_data.empty:
                raise BadRequest("Preprocessed data is empty")
            
            prediction = self.predict(input_data)[0]
            result = self.postprocessing(prediction)
            
            return result
        except BadRequest:
            raise
        except Exception as e:
            log.error(f"Prediction error: {e}")
            raise BadRequest(str(e))


class VietnamRandomForestClassifier(VietnamClassifier):
    """
    Random Forest classifier for Vietnam credit scoring.
    ROC-AUC: ~0.73
    """
    def __init__(self):
        super().__init__(
            model_path='zoo/models/vietnam/rf_classifier_vietnam.joblib',
            label_encoders_path='zoo/models/vietnam/label_encoders_vietnam.joblib'
        )


class VietnamGradientBoostingClassifier(VietnamClassifier):
    """
    Gradient Boosting classifier for Vietnam credit scoring.
    ROC-AUC: ~0.73 (slightly better than RF)
    """
    def __init__(self):
        super().__init__(
            model_path='zoo/models/vietnam/gb_classifier_vietnam.joblib',
            label_encoders_path='zoo/models/vietnam/label_encoders_vietnam.joblib'
        )
