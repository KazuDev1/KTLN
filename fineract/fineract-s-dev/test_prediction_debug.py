#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Debug script để test prediction với different inputs
"""
import requests
import json

BASE_URL = "http://127.0.0.1:8000/api/v1"

# Test cases với các giá trị khác nhau
test_cases = [
    {
        "name": "Good Customer - High income, low risk",
        "data": {
            "age": 45,
            "sex": "male",
            "job": 3,  # highly skilled
            "housing": "own",
            "saving_accounts": "rich",
            "checking_account": "moderate",
            "credit_amount": 1000,
            "duration": 12,
            "purpose": "car",
            "num_previous_loans": 5,
            "num_defaulted": 0,
            "num_on_time_payments": 60,
            "average_payment_delay": 0.0,
            "months_since_last_loan": 24,
            "loan_repayment_rate": 1.0
        }
    },
    {
        "name": "Bad Customer - High risk",
        "data": {
            "age": 22,
            "sex": "female",
            "job": 0,  # unskilled
            "housing": "rent",
            "saving_accounts": "little",
            "checking_account": "little",
            "credit_amount": 50000,
            "duration": 60,
            "purpose": "business",
            "num_previous_loans": 1,
            "num_defaulted": 1,
            "num_on_time_payments": 2,
            "average_payment_delay": 15.5,
            "months_since_last_loan": 3,
            "loan_repayment_rate": 0.3
        }
    },
    {
        "name": "Your original test case",
        "data": {
            "age": 35,
            "sex": "male",
            "job": 2,
            "housing": "own",
            "saving_accounts": "moderate",
            "checking_account": "little",
            "credit_amount": 500220,
            "duration": 10,
            "purpose": "business",
            "num_previous_loans": 2,
            "num_defaulted": 0,
            "num_on_time_payments": 15,
            "average_payment_delay": 2.5,
            "months_since_last_loan": 12,
            "loan_repayment_rate": 0.95
        }
    }
]

print("=" * 80)
print("TESTING PREDICTIONS WITH DIFFERENT INPUTS")
print("=" * 80)

for i, test in enumerate(test_cases, 1):
    print(f"\n{'='*80}")
    print(f"TEST CASE {i}: {test['name']}")
    print(f"{'='*80}")
    
    params = {
        "classifier": "RandomForestClassifierV2",
        "dataset": "german",
        "version": "0.0.2"
    }
    
    try:
        response = requests.post(
            f"{BASE_URL}/algorithms/predict",
            json=test['data'],
            params=params,
            timeout=10
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"✓ Status: {response.status_code}")
            print(f"✓ Risk Label: {result.get('label', 'N/A')}")
            print(f"✓ Probability: {result.get('probability', 0):.4f} ({result.get('probability', 0)*100:.2f}%)")
            print(f"✓ Request ID: {result.get('request_id', 'N/A')}")
            print(f"\nInput summary:")
            print(f"  - Credit Amount: {test['data']['credit_amount']}")
            print(f"  - Duration: {test['data']['duration']} months")
            print(f"  - Age: {test['data']['age']}")
            print(f"  - Loan Repayment Rate: {test['data']['loan_repayment_rate']}")
            print(f"  - Num Defaulted: {test['data']['num_defaulted']}")
        else:
            print(f"✗ Error {response.status_code}: {response.text}")
            
    except requests.exceptions.RequestException as e:
        print(f"✗ Connection Error: {str(e)}")

print(f"\n{'='*80}")
print("ANALYSIS:")
print("If all predictions are the same, check:")
print("1. Model is using correct features")
print("2. Preprocessing is not dropping columns")
print("3. Model was trained properly")
print("=" * 80)
