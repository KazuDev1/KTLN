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
Credit Risk Models

The module contains model definitions of various tested models for credit
assessment
"""

from typing import Any, Dict, List
import joblib
import logging
import pandas as pd
from django.core.exceptions import BadRequest
from sklearn.preprocessing import LabelEncoder
import warnings

log = logging.getLogger(__name__)


class Classifier(object):
    """
    Basic Scorecard Model

    Warning: This class should not be used directly. Use derived classes
    instead.
    """
    def __init__(self,
                 model_path=None,
                 categorical=[],
                 label_encoders_path=None,
                 categorical_path=None):

        self.model_path = model_path
        self.categorical_path = categorical_path
        self.label_encoders_path = label_encoders_path
        self.categorical = categorical
        self._model = None
        self._label_encoders = None
        self._columns = None  # ← Load trained columns
        self._numeric_stats = None  # ← Load mean/std for normalization

    @property
    def model(self):
        if self._model is None and self.model_path:
            try:
                # Suppress sklearn version warnings để load models cũ
                with warnings.catch_warnings():
                    warnings.filterwarnings('ignore')
                    self._model = joblib.load(self.model_path)
            except Exception as e:
                log.error(f"Could not load model from {self.model_path}: {type(e).__name__}: {str(e)}")
                log.error("Vui lòng retrain models bằng ml/model_notebook.ipynb")
                return None
        return self._model

    @property
    def label_encoders(self):
        if self._label_encoders is None and self.label_encoders_path:
            try:
                # Suppress sklearn version warnings để load encoders cũ
                with warnings.catch_warnings():
                    warnings.filterwarnings('ignore')
                    self._label_encoders = joblib.load(self.label_encoders_path)
            except Exception as e:
                log.error(f"Could not load label encoders from {self.label_encoders_path}: {type(e).__name__}: {str(e)}")
                log.error("Vui lòng retrain models bằng ml/model_notebook.ipynb")
                return {}
        return self._label_encoders

    @property
    def columns(self):
        """Load training columns to ensure feature order matches"""
        if self._columns is None:
            # Try to load columns from model directory
            model_dir = self.model_path.rsplit('/', 1)[0]
            
            # For v0.0.2 models
            if 'v0.0.2' in self.model_path:
                columns_path = f"{model_dir}/columns_v0.0.2.joblib"
            else:
                columns_path = f"{model_dir}/columns.joblib"
            
            try:
                self._columns = joblib.load(columns_path)
            except Exception as e:
                log.debug(f"Could not load columns from {columns_path}: {str(e)}")
                self._columns = None
        return self._columns

    @property
    def numeric_stats(self):
        """Load mean and std for numeric columns normalization"""
        if self._numeric_stats is None and self.model_path:
            # Try to load numeric_stats from model directory
            model_dir = self.model_path.rsplit('/', 1)[0]
            stats_path = f"{model_dir}/numeric_stats.joblib"
            
            try:
                with warnings.catch_warnings():
                    warnings.filterwarnings('ignore')
                    self._numeric_stats = joblib.load(stats_path)
                    log.info(f"Loaded numeric_stats for {len(self._numeric_stats)} columns")
            except Exception as e:
                log.warning(f"Could not load numeric_stats from {stats_path}: {str(e)}")
                log.warning("Numeric columns will not be normalized. This may cause prediction errors.")
                self._numeric_stats = {}
        return self._numeric_stats or {}

    # def __str__(self):
    #     return f"""
    #     Model Object
    #     ----------------------------------------------------------------

    #     Classifier: {self.classifier().__class__.__name__}
    #     Test Size: {self.test_size}
    #     Random State: {self.random_state}
    #     Number of Splits: {self.n_splits}
    #     Parameter Grid: {self.params}

    #     {self.model}
    #     """

    def preprocessing(self, data: Dict[str, Any]):
        """
        Preprocess python dict object for prediction

        Parameters
        ----------
        data: dict
            dictionary of data to predict
        """

        categorical = [x for x in self.categorical if x != 'risk']
        log.info(f"Categorical fields to transform: {categorical}")

        # Normalize keys: lowercase and replace spaces with underscores
        # Also explicitly handle creditAmount -> credit_amount
        normalized_data = {}
        for key, value in data.items():
            if type(value) == str:
                value = value  # keep string values as is
            
            new_key = key.lower().replace(' ', '_')
            if key == 'creditAmount':
                new_key = 'credit_amount'
            
            normalized_data[new_key] = value
            
        data = pd.DataFrame(normalized_data, index=[0])
        log.info(f"Data columns after normalization: {data.columns.tolist()}")

        # fill missing values
        le = self.label_encoders
        log.info(f"Available LabelEncoders: {list(le.keys())}")
        
        # Fill NaN loan history với 0
        loan_history_cols = ['num_previous_loans', 'loan_repayment_rate', 'num_defaulted', 
                            'months_since_last_loan', 'average_payment_delay', 'num_on_time_payments']
        
        for col in loan_history_cols:
            if col in data.columns and pd.isna(data[col]).any():
                data[col] = data[col].fillna(0)
        
        data = data.dropna()

        # Collect all validation errors before raising
        validation_errors = []
        missing_fields = []
        invalid_values = []

        # Check for missing required categorical fields
        for category in categorical:
            if category not in data.columns:
                missing_fields.append(category)
                log.warning(f"Category '{category}' not found in input data columns: {data.columns.tolist()}")
        
        if missing_fields:
            available_classes_info = []
            for field in missing_fields:
                if field in le and hasattr(le[field], 'classes_'):
                    classes = list(le[field].classes_)
                    available_classes_info.append(f"  - {field}: {classes}")
            error_msg = f"Missing required fields: {', '.join(missing_fields)}"
            if available_classes_info:
                error_msg += f"\nExpected values for missing fields:\n" + "\n".join(available_classes_info)
            validation_errors.append(error_msg)

        # convert categoricals and validate values
        for category in categorical:
            if category not in data.columns:
                continue  # Already handled above
                
            if category not in le:
                log.error(f"LabelEncoder for category '{category}' not found in saved encoders. Available: {list(le.keys())}")
                raise ValueError(f"LabelEncoder for category '{category}' is missing. Model may be corrupted.")
            
            try:
                # Get the value(s) to transform
                values = data[category].values
                log.info(f"Transforming category '{category}' with values: {values}")
                
                # Check if LabelEncoder has classes
                if hasattr(le[category], 'classes_'):
                    log.info(f"LabelEncoder '{category}' available classes: {le[category].classes_}")
                
                # Transform using LabelEncoder
                transformed = le[category].transform(values)
                data[category] = transformed
                log.info(f"Successfully transformed '{category}': {values} -> {transformed}")
                
            except ValueError as e:
                # This happens when value is not in LabelEncoder classes
                value_str = str(list(values)) if hasattr(values, '__iter__') and not isinstance(values, str) else str(values)
                available_classes = le[category].classes_ if hasattr(le[category], 'classes_') else 'N/A'
                error_msg = f"Invalid value in field '{category}': {value_str}. "
                error_msg += f"Valid values: {list(available_classes) if hasattr(available_classes, '__iter__') and not isinstance(available_classes, str) else available_classes}"
                invalid_values.append(error_msg)
                log.error(error_msg)
                log.error(f"Full error: {str(e)}")
            except Exception as e:
                error_msg = f"Failed to transform category '{category}': {str(e)}"
                invalid_values.append(error_msg)
                log.error(error_msg)
                log.error(f"Value: {values}, LabelEncoder type: {type(le[category])}")

        # Combine all validation errors
        if validation_errors or invalid_values:
            combined_error = "Validation failed:\n"
            if validation_errors:
                combined_error += "\n".join(validation_errors) + "\n"
            if invalid_values:
                combined_error += "\n".join(invalid_values)
            raise ValueError(combined_error)

        # ← REMOVE RISK COLUMN NẾU CÓ (vì là target, không dùng cho prediction)
        if 'risk' in data.columns:
            data = data.drop(columns=['risk'])
        
        # Convert remaining string columns to numeric if they should be numeric
        # This handles cases where fields like 'job' are numeric in training but sent as string
        # German Credit Dataset job mapping (based on common values):
        # 0: unemployed/unskilled, 1: unskilled resident, 2: skilled, 3: highly skilled
        job_mapping = {
            'unemployed': 0, 'unskilled': 0, 'unemployed/unskilled': 0,
            'unskilled_resident': 1, 'unskilled resident': 1,
            'skilled': 2, 'employed': 2, 'skilled employee': 2,
            'highly_skilled': 3, 'highly skilled': 3, 'management': 3, 'doctor': 3, 'self-employed': 3
        }
        
        trained_columns = self.columns
        if trained_columns:
            trained_columns = [c for c in trained_columns if c != 'risk']
            
            for col in data.columns:
                if col in trained_columns and col not in categorical:
                    # This column should be numeric but might be string
                    if data[col].dtype == 'object' or pd.api.types.is_string_dtype(data[col]):
                        # Special handling for 'job' field
                        if col == 'job':
                            job_value = data[col].iloc[0] if len(data[col]) > 0 else None
                            if job_value and isinstance(job_value, str):
                                # Try mapping first
                                job_lower = job_value.lower().strip()
                                mapped_value = None
                                for key, value in job_mapping.items():
                                    if key.lower() == job_lower:
                                        mapped_value = value
                                        break
                                
                                if mapped_value is not None:
                                    data[col] = mapped_value
                                    log.info(f"Mapped job '{job_value}' to numeric value: {mapped_value}")
                                else:
                                    # Try direct numeric conversion
                                    try:
                                        numeric_value = pd.to_numeric(data[col], errors='coerce')
                                        if not numeric_value.isna().all():
                                            data[col] = numeric_value
                                            log.info(f"Converted job '{job_value}' to numeric: {data[col].values}")
                                        else:
                                            error_msg = f"Job value '{job_value}' not found in mapping. Available mappings: {list(job_mapping.keys())}"
                                            log.error(error_msg)
                                            raise ValueError(error_msg)
                                    except Exception as e:
                                        error_msg = f"Failed to convert job '{job_value}' to numeric: {str(e)}. Available mappings: {list(job_mapping.keys())}"
                                        log.error(error_msg)
                                        raise ValueError(error_msg) from e
                        else:
                            # For other non-categorical string columns, try direct conversion
                            try:
                                numeric_value = pd.to_numeric(data[col], errors='coerce')
                                if not numeric_value.isna().all():
                                    data[col] = numeric_value
                                    log.info(f"Converted column '{col}' from string to numeric: {data[col].values}")
                                else:
                                    log.warning(f"Could not convert column '{col}' to numeric. Values: {data[col].values}")
                            except Exception as e:
                                log.warning(f"Failed to convert column '{col}' to numeric: {str(e)}")
        
        # Normalize numeric columns using saved mean/std from training
        numeric_stats = self.numeric_stats
        if numeric_stats:
            for col in data.columns:
                if col in numeric_stats and col not in categorical:
                    stats = numeric_stats[col]
                    mean_val = stats.get('mean', 0)
                    std_val = stats.get('std', 1)
                    
                    if std_val == 0:
                        log.warning(f"Std is 0 for column '{col}', skipping normalization")
                    else:
                        # Get original value before normalization
                        original_value = data[col].iloc[0] if len(data[col]) > 0 else None
                        
                        # Normalize: (x - mean) / std
                        normalized = (data[col].astype('float') - mean_val) / std_val
                        
                        # Clip extreme outliers to prevent model prediction errors
                        # Most normalized values should be within -3 to +3 standard deviations
                        # Clip to -5 to +5 to allow some outli ers but prevent extreme values
                        clip_min, clip_max = -5.0, 5.0
                        normalized_abs = normalized.abs() if hasattr(normalized, 'abs') else pd.Series(normalized).abs()
                        if (normalized_abs > 5.0).any():
                            normalized_before_clip = normalized.iloc[0] if hasattr(normalized, 'iloc') else float(normalized.values[0])
                            log.warning(f"Outlier detected in column '{col}': original={original_value}, "
                                      f"normalized={normalized_before_clip:.4f}, mean={mean_val:.2f}, std={std_val:.2f}. "
                                      f"Clipping to [{clip_min}, {clip_max}]")
                            normalized = normalized.clip(lower=clip_min, upper=clip_max)
                        
                        data[col] = normalized
                        log.info(f"Normalized column '{col}': original={original_value}, "
                               f"normalized={data[col].values[0]:.4f} (mean={mean_val:.4f}, std={std_val:.4f})")
        else:
            log.warning("No numeric_stats available. Numeric columns are not normalized!")
        
        # ← REORDER COLUMNS để match training set
        log.info(f"Trained columns: {trained_columns}")
        log.info(f"Data columns before filtering: {data.columns.tolist()}")
        
        if trained_columns:
            # Remove 'risk' từ trained columns nếu có
            trained_columns = [c for c in trained_columns if c != 'risk']
            # Select only columns that were in training
            available_cols = [c for c in trained_columns if c in data.columns]
            log.info(f"Available columns (intersection): {available_cols}")
            data = data[available_cols]

        return data

    def predict(self, data):
        """
        Predict scorecard model

        Args:
            data: array
                Data to perform prediction on.
        """
        return self.model.predict_proba(data)

    def postprocessing(self, prediction):
        probability = float(prediction[1])
        label = "bad"
        color = "red"
        if probability > 0.5:
            label = "good"
            color = "green"
        
        method = self.__class__.__name__
        
        return {
            "probability": probability,
            "label": label,
            "method": method,
            "color": color,
            "wilkis_lambda": None,
            "pillais_trace": None,
            "hotelling_tawley": None,
            "roys_reatest_roots": None
        }

    def compute_prediction(self, data: Dict[str, Any]):
        try:
            input_data = self.preprocessing(data)
            log.info(f"Data shape after preprocessing: {input_data.shape}")
            log.info(f"Data columns: {input_data.columns.tolist()}")
            log.info(f"Data content: {input_data.to_dict(orient='records')}")
            
            if input_data.empty:
                raise BadRequest("Preprocessed data is empty. Check input fields.")

            prediction = self.predict(input_data)[0]
            prediction = self.postprocessing(prediction)
        except Exception as e:
            log.debug(f'An error occured: {str(e)}')
            raise BadRequest(str(e))

        return prediction


class RandomForestClassifier(Classifier):
    def __init__(
        self,
        model_path='zoo/models/german/rf_classifier.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(RandomForestClassifier, self).__init__(model_path, categorical,
                                                     label_encoders_path)


class SVC(Classifier):
    def __init__(
        self,
        model_path='zoo/models/german/svc_classifier.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(SVC, self).__init__(model_path, categorical, label_encoders_path)


class MLP(Classifier):
    def __init__(
        self,
        model_path='zoo/models/german/mlp_classifier.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(MLP, self).__init__(model_path, categorical, label_encoders_path)


class GradientBoostClassifier(Classifier):
    def __init__(
        self,
        model_path='zoo/models/german/gb_classifier.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(GradientBoostClassifier, self).__init__(model_path, categorical,
                                                      label_encoders_path)


class RandomForestClassifierV2(Classifier):
    """Random Forest v0.0.2 with Loan History Features"""
    def __init__(
        self,
        model_path='zoo/models/german/randomforestclassifier_v0.0.2.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders_v0.0.2.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical_v0.0.2.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(RandomForestClassifierV2, self).__init__(model_path, categorical,
                                                       label_encoders_path)


class SVCV2(Classifier):
    """SVM v0.0.2 with Loan History Features"""
    def __init__(
        self,
        model_path='zoo/models/german/svc_v0.0.2.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders_v0.0.2.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical_v0.0.2.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(SVCV2, self).__init__(model_path, categorical, label_encoders_path)


class MLPV2(Classifier):
    """MLP v0.0.2 with Loan History Features"""
    def __init__(
        self,
        model_path='zoo/models/german/mlp_v0.0.2.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders_v0.0.2.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical_v0.0.2.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(MLPV2, self).__init__(model_path, categorical, label_encoders_path)


class GradientBoostClassifierV2(Classifier):
    """Gradient Boosting v0.0.2 with Loan History Features"""
    def __init__(
        self,
        model_path='zoo/models/german/gradientboostclassifier_v0.0.2.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders_v0.0.2.joblib'):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical_v0.0.2.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(GradientBoostClassifierV2, self).__init__(model_path, categorical,
                                                        label_encoders_path)
