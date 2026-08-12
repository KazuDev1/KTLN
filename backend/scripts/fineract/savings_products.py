"""Definitions for the simulated HD Bank payment account (DEV/demo only)."""

SIMULATED_BANK_SAVINGS_PRODUCTS = [
    {
        "name": "HD Bank Payment Account",
        "shortName": "HDBPAY",
        "description": "Simulated HD Bank payment account for P2P users (DEV only)",
        "currencyCode": "VND",
        "digitsAfterDecimal": 0,
        "inMultiplesOf": 1,
        "nominalAnnualInterestRate": 0.0,
        "interestCompoundingPeriodType": 1,
        "interestPostingPeriodType": 4,
        "interestCalculationType": 1,
        "interestCalculationDaysInYearType": 365,
        "allowOverdraft": False,
        "withdrawalFeeForTransfers": False,
        "enforceMinRequiredBalance": False,
        "accountingRule": 1,
        "locale": "en",
    }
]
