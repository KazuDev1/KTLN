#!/usr/bin/env python
"""
Register Models v0.0.2 to Database
Script này register các models mới (v0.0.2 with loan history) vào Django database
"""

import os
import sys
import django
import io

# Fix encoding cho Windows
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Setup Django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
django.setup()

from api.models import Algorithm, Dataset

def register_models_v2():
    """Register models version 0.0.2 with loan history features"""
    
    print("="*70)
    print("REGISTERING MODELS v0.0.2 (With Loan History)")
    print("="*70)
    
    # Get or create dataset
    dataset, created = Dataset.objects.get_or_create(
        name='german',
        defaults={'region': 'germany'}
    )
    if created:
        print(f"OK - Created dataset: {dataset.name}")
    else:
        print(f"OK - Using existing dataset: {dataset.name}")
    
    # Models to register
    models_info = [
        {
            'classifier': 'RandomForestClassifierV2',
            'description': 'Random Forest with Loan History Features (v0.0.2)',
            'algorithm': 'RandomForestClassifierV2'
        },
        {
            'classifier': 'SVCV2',
            'description': 'Support Vector Machine with Loan History Features (v0.0.2)',
            'algorithm': 'SVCV2'
        },
        {
            'classifier': 'MLPV2',
            'description': 'Multi-Layer Perceptron with Loan History Features (v0.0.2)',
            'algorithm': 'MLPV2'
        },
        {
            'classifier': 'GradientBoostClassifierV2',
            'description': 'Gradient Boosting with Loan History Features (v0.0.2)',
            'algorithm': 'GradientBoostClassifierV2'
        }
    ]
    
    # Register each model
    print("\nRegistering algorithms...")
    for model_info in models_info:
        algorithm, created = Algorithm.objects.get_or_create(
            classifier=model_info['classifier'],
            dataset=dataset,
            version='0.0.2',
            status='production',
            defaults={
                'description': model_info['description'],
                'created_by': 'system'
            }
        )
        
        if created:
            print(f"  OK - Registered: {model_info['classifier']} (ID: {algorithm.id})")
        else:
            print(f"  WARN - Already exists: {model_info['classifier']} (ID: {algorithm.id})")
    
    print("\n" + "="*70)
    print("OK - Registration complete!")
    print("="*70)
    
    # List all algorithms
    print("\nAll algorithms in database:")
    for algo in Algorithm.objects.all().order_by('version'):
        print(f"  - {algo.classifier:30} v{algo.version:5} {algo.dataset.name:10} {algo.status}")

if __name__ == '__main__':
    register_models_v2()
