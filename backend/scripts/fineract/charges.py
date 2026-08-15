"""DEV-only Fineract charge definitions."""

PLATFORM_CHARGES = [
    {
        "name": "P2P Platform Service Fee",
        "currencyCode": "VND",
        "amount": 1.0,
        "active": True,
        "penalty": False,
        "chargeAppliesToCode": "chargeAppliesTo.loan",
        "chargeTimeTypeCode": "chargeTimeType.disbursement",
        "chargeCalculationTypeCode": "chargeCalculationType.percent.of.amount",
    }
]
