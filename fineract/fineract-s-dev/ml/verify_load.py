
import joblib
import os
import sys
import logging
import pandas as pd
import numpy as np

# Setup logging
logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

def verify_load():
    log.info("Checking current working directory: %s", os.getcwd())
    
    models_to_check = [
        'zoo/models/german/rf_classifier.joblib',
        'zoo/models/german/gb_classifier.joblib',
        'zoo/models/german/categorical.joblib',
        'zoo/models/german/label_encoders.joblib',
        'zoo/models/german/columns.joblib'
    ]
    
    for path in models_to_check:
        if os.path.exists(path):
            log.info(f"File exists: {path}")
            try:
                obj = joblib.load(path)
                log.info(f"Successfully loaded: {path}")
                log.info(f"Type: {type(obj)}")
                if isinstance(obj, list):
                    log.info(f"Content: {obj}")
                    with open("columns_debug.txt", "w") as f:
                        f.write(str(obj))
            except Exception as e:
                log.error(f"FAILED to load {path}: {e}")
                import traceback
                traceback.print_exc()
        else:
            log.error(f"File NOT FOUND: {path}")

    # Try to simulate the prediction flow
    try:
        log.info("Attempting to load GradientBoostClassifier via class...")
        # Mocking the class structure slightly to avoid importing the whole app if paths are weird
        # But let's try to import from ml.classifiers if we are in the root
        sys.path.append(os.getcwd())
        from ml.classifiers import GradientBoostClassifier
        
        clf = GradientBoostClassifier()
        log.info("GradientBoostClassifier initialized.")
        
        if clf.model:
            log.info("Model property accessed successfully.")
        else:
            log.error("Model property returned None.")
            
    except Exception as e:
        log.error(f"Error initializing Classifier: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    verify_load()
