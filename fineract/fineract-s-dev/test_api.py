# -*- coding: utf-8 -*-
import requests
import json
import sys
import io

# Set UTF-8 encoding for Windows console
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

BASE_URL = "http://127.0.0.1:8000/api/v1"

# Dữ liệu test
applicant_data = {
    "age": 35,
    "sex": "male",
    "job": 2,
    "housing": "own",
    "saving_accounts": "moderate",
    "checking_account": "little",
    "credit_amount": 5000,
    "duration": 36,
    "purpose": "business"
}

# Test các classifiers có sẵn
classifiers = [
    "linearRegression",
    "polynomialRegression"
]

print("="*70)
print("TEST FINERACT CREDIT SCORECARD API")
print("="*70)

for classifier in classifiers:
    print(f"\n\n📊 Testing: {classifier}")
    print("-" * 70)
    
    params = {
        "classifier": classifier,
        "dataset": "german",
        "version": "0.0.1"
    }
    
    try:
        response = requests.post(
            f"{BASE_URL}/algorithms/predict",
            json=applicant_data,
            params=params,
            timeout=10
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"✓ Status: {response.status_code}")
            print(f"✓ Probability: {result.get('probability', 'N/A'):.4f}")
            print(f"✓ Color: {result.get('color', 'N/A')}")
            print(f"✓ Method: {result.get('method', 'N/A')}")
            if 'request_id' in result:
                print(f"✓ Request ID: {result['request_id']}")
        else:
            print(f"✗ Error {response.status_code}: {response.text}")
            
    except requests.exceptions.RequestException as e:
        print(f"✗ Connection Error: {str(e)}")

print("\n\n" + "="*70)
print("✓ Testing completed!")
print("="*70)
