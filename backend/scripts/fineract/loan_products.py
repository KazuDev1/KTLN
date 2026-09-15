# loan_products.py
# Fineract Loan Product Definitions for P2P Lending (DEV BUSINESS CONFIG)
# 
# These values are for development/testing only and represent DEV / BUSINESS SIMULATION CONFIG,
# NOT official interest rates of commercial banks.
#
# Note: The interest bounds defined here (minInterestRatePerPeriod / maxInterestRatePerPeriod)
# indicate the allowed range. The actual interest rate is selected by the borrower during
# the loan request phase within this range.

LOAN_PRODUCTS = [
    {
        "name": "P2P Consumer Loan",
        "shortName": "P2PC",
        "description": "Flexible personal consumer loan for P2P lending",
        "currencyCode": "VND",
        "digitsAfterDecimal": 0,
        "inMultiplesOf": 100000,
        
        "principal": 20000000,
        "minPrincipal": 1000000,
        "maxPrincipal": 100000000,
        
        "numberOfRepayments": 12,
        "minNumberOfRepayments": 3,
        "maxNumberOfRepayments": 36,
        "repaymentEvery": 1,
        "repaymentFrequencyType": 2, # MONTHS
        
        "interestRatePerPeriod": 1.5,
        "minInterestRatePerPeriod": 0.5,
        "maxInterestRatePerPeriod": 3.0,
        "interestRateFrequencyType": 2, # PER MONTH
        "interestType": 0, # FLAT / DECLINING BALANCE (Declining Balance = 0, Flat = 1. Wait, Fineract uses 0 = Declining Balance, 1 = Flat. Let's use 0 as per user: Declining Balance)
        "interestCalculationPeriodType": 1, # SAME AS REPAYMENT PERIOD
        
        "amortizationType": 1, # EQUAL INSTALLMENTS
        "transactionProcessingStrategyCode": "mifos-standard-strategy",
        "multiDisburseLoan": False,
        "isInterestRecalculationEnabled": False,
        
        "graceOnArrearsAgeing": 0,
        "overdueDaysForNPA": 90,
        
        "daysInYearType": 365,
        "daysInMonthType": 30,
        
        "accountingRule": 1, # NONE
        "locale": "en",
        "dateFormat": "dd MMMM yyyy"
    },
    {
        "name": "P2P Salary Loan",
        "shortName": "P2PS",
        "description": "Unsecured salary-based personal loan",
        "currencyCode": "VND",
        "digitsAfterDecimal": 0,
        "inMultiplesOf": 100000,
        
        "principal": 30000000,
        "minPrincipal": 5000000,
        "maxPrincipal": 200000000,
        
        "numberOfRepayments": 12,
        "minNumberOfRepayments": 3,
        "maxNumberOfRepayments": 60,
        "repaymentEvery": 1,
        "repaymentFrequencyType": 2,
        
        "interestRatePerPeriod": 1.2,
        "minInterestRatePerPeriod": 0.4,
        "maxInterestRatePerPeriod": 2.5,
        "interestRateFrequencyType": 2,
        "interestType": 0,
        "interestCalculationPeriodType": 1,
        
        "amortizationType": 1,
        "transactionProcessingStrategyCode": "mifos-standard-strategy",
        "multiDisburseLoan": False,
        "isInterestRecalculationEnabled": False,
        "graceOnArrearsAgeing": 0,
        "overdueDaysForNPA": 90,
        "daysInYearType": 365,
        "daysInMonthType": 30,
        "accountingRule": 1,
        "locale": "en",
        "dateFormat": "dd MMMM yyyy"
    },
    {
        "name": "P2P Home Loan",
        "shortName": "P2PH",
        "description": "Long-term housing purchase / construction / renovation loan",
        "currencyCode": "VND",
        "digitsAfterDecimal": 0,
        "inMultiplesOf": 100000,
        
        "principal": 300000000,
        "minPrincipal": 50000000,
        "maxPrincipal": 1000000000,
        
        "numberOfRepayments": 60,
        "minNumberOfRepayments": 12,
        "maxNumberOfRepayments": 120,
        "repaymentEvery": 1,
        "repaymentFrequencyType": 2,
        
        "interestRatePerPeriod": 0.7,
        "minInterestRatePerPeriod": 0.4,
        "maxInterestRatePerPeriod": 1.2,
        "interestRateFrequencyType": 2,
        "interestType": 0,
        "interestCalculationPeriodType": 1,
        
        "amortizationType": 1,
        "transactionProcessingStrategyCode": "mifos-standard-strategy",
        "multiDisburseLoan": False,
        "isInterestRecalculationEnabled": False,
        "graceOnArrearsAgeing": 0,
        "overdueDaysForNPA": 90,
        "daysInYearType": 365,
        "daysInMonthType": 30,
        "accountingRule": 1,
        "locale": "en",
        "dateFormat": "dd MMMM yyyy"
    },
    {
        "name": "P2P Auto Loan",
        "shortName": "P2PA",
        "description": "Vehicle purchase financing",
        "currencyCode": "VND",
        "digitsAfterDecimal": 0,
        "inMultiplesOf": 100000,
        
        "principal": 300000000,
        "minPrincipal": 50000000,
        "maxPrincipal": 1500000000,
        
        "numberOfRepayments": 36,
        "minNumberOfRepayments": 6,
        "maxNumberOfRepayments": 84,
        "repaymentEvery": 1,
        "repaymentFrequencyType": 2,
        
        "interestRatePerPeriod": 0.8,
        "minInterestRatePerPeriod": 0.5,
        "maxInterestRatePerPeriod": 1.5,
        "interestRateFrequencyType": 2,
        "interestType": 0,
        "interestCalculationPeriodType": 1,
        
        "amortizationType": 1,
        "transactionProcessingStrategyCode": "mifos-standard-strategy",
        "multiDisburseLoan": False,
        "isInterestRecalculationEnabled": False,
        "graceOnArrearsAgeing": 0,
        "overdueDaysForNPA": 90,
        "daysInYearType": 365,
        "daysInMonthType": 30,
        "accountingRule": 1,
        "locale": "en",
        "dateFormat": "dd MMMM yyyy"
    },
    {
        "name": "P2P Business Loan",
        "shortName": "P2PB",
        "description": "Small business financing via P2P marketplace",
        "currencyCode": "VND",
        "digitsAfterDecimal": 0,
        "inMultiplesOf": 100000,
        
        "principal": 100000000,
        "minPrincipal": 20000000,
        "maxPrincipal": 500000000,
        
        "numberOfRepayments": 12,
        "minNumberOfRepayments": 6,
        "maxNumberOfRepayments": 60,
        "repaymentEvery": 1,
        "repaymentFrequencyType": 2,
        
        "interestRatePerPeriod": 2.0,
        "minInterestRatePerPeriod": 0.8,
        "maxInterestRatePerPeriod": 3.0,
        "interestRateFrequencyType": 2,
        "interestType": 0,
        "interestCalculationPeriodType": 1,
        
        "amortizationType": 1,
        "transactionProcessingStrategyCode": "mifos-standard-strategy",
        "multiDisburseLoan": False,
        "isInterestRecalculationEnabled": False,
        "graceOnArrearsAgeing": 0,
        "overdueDaysForNPA": 90,
        "daysInYearType": 365,
        "daysInMonthType": 30,
        "accountingRule": 1,
        "locale": "en",
        "dateFormat": "dd MMMM yyyy"
    }
]
