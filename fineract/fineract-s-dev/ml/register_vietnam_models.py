"""
Script to register Vietnam dataset and classifiers into the database.
Run this after migrations: python manage.py shell < ml/register_vietnam_models.py
"""

import os
import sys

# Setup Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'server.settings')

import django
django.setup()

from api.models import Dataset, Algorithm
from ml.vietnam_classifier import VietnamRandomForestClassifier, VietnamGradientBoostingClassifier

def register_vietnam_models():
    print("🇻🇳 Registering Vietnam Credit Scoring Models")
    print("=" * 50)
    
    # Create or get Vietnam dataset
    dataset, created = Dataset.objects.get_or_create(
        name='vietnam',
        defaults={'region': 'Vietnam'}
    )
    if created:
        print(f"✅ Created dataset: {dataset.name}")
    else:
        print(f"ℹ️ Dataset already exists: {dataset.name}")
    
    # Register Random Forest
    rf_algo, created = Algorithm.objects.get_or_create(
        classifier='VietnamRandomForestClassifier',
        version='1.0.0',
        dataset=dataset,
        defaults={
            'description': 'Random Forest for Vietnam credit scoring (24 features from P2P lending data)',
            'status': 'production',
            'created_by': 'system'
        }
    )
    if created:
        print(f"✅ Registered: {rf_algo.classifier} v{rf_algo.version}")
    else:
        print(f"ℹ️ Already exists: {rf_algo.classifier} v{rf_algo.version}")
    
    # Register Gradient Boosting
    gb_algo, created = Algorithm.objects.get_or_create(
        classifier='VietnamGradientBoostingClassifier',
        version='1.0.0',
        dataset=dataset,
        defaults={
            'description': 'Gradient Boosting for Vietnam credit scoring (24 features from P2P lending data)',
            'status': 'production',
            'created_by': 'system'
        }
    )
    if created:
        print(f"✅ Registered: {gb_algo.classifier} v{gb_algo.version}")
    else:
        print(f"ℹ️ Already exists: {gb_algo.classifier} v{gb_algo.version}")
    
    print("\n📊 Current Vietnam Algorithms:")
    for algo in Algorithm.objects.filter(dataset=dataset):
        print(f"   ID={algo.id}: {algo.classifier} v{algo.version} ({algo.status})")
    
    print("\n🎉 Registration complete!")


if __name__ == '__main__':
    register_vietnam_models()
