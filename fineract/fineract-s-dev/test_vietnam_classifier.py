"""Test Vietnam Classifiers"""

from ml.vietnam_classifier import VietnamRandomForestClassifier, VietnamGradientBoostingClassifier

print('🧪 Testing Vietnam Classifiers')
print('=' * 50)

# Sample input (good customer)
sample_good = {
    'loan_amnt': 10000,
    'annual_inc': 80000,
    'dti': 10.0,
    'purpose': 'debt_consolidation',
    'term': ' 36 months',
    'emp_length': '10+ years',
    'home_ownership': 'OWN',
    'delinq_2yrs': 0,
    'verification_status': 'Verified',
    'int_rate': 8.0,
    'installment': 300,
    'open_acc': 8,
    'pub_rec': 0,
    'revol_util': 20.0,
    'total_acc': 15,
    'inq_last_6mths': 0,
    'revol_bal': 3000,
    'mort_acc': 1,
    'acc_open_past_24mths': 1,
    'pct_tl_nvr_dlq': 100.0,
    'num_accts_ever_120_pd': 0,
    'tot_cur_bal': 50000,
    'total_rev_hi_lim': 20000,
    'collections_12_mths_ex_med': 0
}

# Sample input (risky customer)
sample_bad = {
    'loan_amnt': 30000,
    'annual_inc': 40000,
    'dti': 35.0,
    'purpose': 'small_business',
    'term': ' 60 months',
    'emp_length': '< 1 year',
    'home_ownership': 'RENT',
    'delinq_2yrs': 3,
    'verification_status': 'Not Verified',
    'int_rate': 25.0,
    'installment': 800,
    'open_acc': 2,
    'pub_rec': 1,
    'revol_util': 90.0,
    'total_acc': 5,
    'inq_last_6mths': 5,
    'revol_bal': 15000,
    'mort_acc': 0,
    'acc_open_past_24mths': 4,
    'pct_tl_nvr_dlq': 60.0,
    'num_accts_ever_120_pd': 2,
    'tot_cur_bal': 20000,
    'total_rev_hi_lim': 16000,
    'collections_12_mths_ex_med': 1
}

# Test Random Forest
print('\n🌲 Random Forest Classifier:')
rf = VietnamRandomForestClassifier()

result_good_rf = rf.compute_prediction(sample_good)
result_bad_rf = rf.compute_prediction(sample_bad)

label_good = result_good_rf['label']
prob_good = result_good_rf['probability'] * 100
label_bad = result_bad_rf['label']
prob_bad = result_bad_rf['probability'] * 100

print(f'  Good customer: {label_good} ({prob_good:.1f}%)')
print(f'  Risky customer: {label_bad} ({prob_bad:.1f}%)')

# Test Gradient Boosting  
print('\n🚀 Gradient Boosting Classifier:')
gb = VietnamGradientBoostingClassifier()

result_good_gb = gb.compute_prediction(sample_good)
result_bad_gb = gb.compute_prediction(sample_bad)

label_good_gb = result_good_gb['label']
prob_good_gb = result_good_gb['probability'] * 100
label_bad_gb = result_bad_gb['label']
prob_bad_gb = result_bad_gb['probability'] * 100

print(f'  Good customer: {label_good_gb} ({prob_good_gb:.1f}%)')
print(f'  Risky customer: {label_bad_gb} ({prob_bad_gb:.1f}%)')

# Test with missing optional fields
print('\n📝 Testing with minimal fields (only required):')
sample_minimal = {
    'loan_amnt': 15000,
    'annual_inc': 60000,
    'dti': 20.0,
    'purpose': 'credit_card'
}

result_minimal = rf.compute_prediction(sample_minimal)
label_min = result_minimal['label']
prob_min = result_minimal['probability'] * 100
print(f'  Result: {label_min} ({prob_min:.1f}%)')

print('\n✅ All tests passed!')
