# -*- coding: utf-8 -*-
"""
Test Models v0.0.2 (With Loan History Features)
Script test rieng cho models co loan history
"""
import os
import sys
import django
from datetime import datetime

# Setup Django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
django.setup()

from ml.classifiers import (
    GradientBoostClassifierV2, MLPV2, 
    RandomForestClassifierV2, SVCV2
)


def test_models_v2():
    """Test toan bo models v0.0.2"""
    print("\n" + "="*80)
    print("TEST MODELS V0.0.2 (WITH LOAN HISTORY)")
    print("="*80)
    
    # Test data - PHAI CO DAY DU LOAN HISTORY FEATURES
    test_data = {
        "age": 35,
        "sex": "male",
        "job": 2,
        "housing": "own",
        "credit_amount": 5000,
        "duration": 36,
        "purpose": "business",
        # Loan history features (bat buoc cho v0.0.2)
        "num_previous_loans": 2,
        "loan_repayment_rate": 0.92,
        "num_defaulted": 0,
        "months_since_last_loan": 8,
        "average_payment_delay": 3,
        "num_on_time_payments": 24
    }
    
    # Models v0.0.2
    models = {
        'RandomForestV2': RandomForestClassifierV2(),
        'SVCV2': SVCV2(),
        'MLPV2': MLPV2(),
        'GradientBoostV2': GradientBoostClassifierV2()
    }
    
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    results = {
        'timestamp': timestamp,
        'test_data': test_data,
        'predictions': {}
    }
    
    for model_name, classifier in models.items():
        print(f"\n--- {model_name} ---")
        try:
            result = classifier.compute_prediction(test_data.copy())
            results['predictions'][model_name] = result
            
            print(f"  Status: [OK]")
            print(f"  Label: {result.get('label', 'N/A')}")
            print(f"  Probability: {result.get('probability', 'N/A'):.4f}")
            
        except Exception as e:
            results['predictions'][model_name] = {'error': str(e)}
            print(f"  Status: [ERROR]")
            error_msg = str(e)[:80]
            print(f"  Error: {error_msg}")
    
    # Print summary
    print("\n" + "="*80)
    print("SUMMARY")
    print("="*80)
    success = len([r for r in results['predictions'].values() if 'error' not in r])
    total = len(results['predictions'])
    print(f"Passed: {success}/{total}")
    
    if success == total:
        print("\n[SUCCESS] Tat ca models v0.0.2 hoat dong OK!")
    else:
        print("\n[WARNING] Mot so models co loi - can retrain!")
        print("\nCach fix:")
        print("  1. Chay: python ml/retrain_with_history.py")
        print("  2. Sau do chay lai: python test_model_v2_only.py")
    
    print("\n" + "="*80)


if __name__ == '__main__':
    test_models_v2()
