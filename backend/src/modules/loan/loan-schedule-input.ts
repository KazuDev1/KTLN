import type {
  FineractLoanProduct,
  FineractLoanSchedule,
} from '@integrations/integration.types';

export const MONTHLY_REPAYMENT_CODES = new Set([
  'repaymentfrequency.periodmonths',
  'repaymentfrequency.month',
]);

export const MONTHLY_REPAYMENT_VALUES = new Set(['months', 'month']);

export function isMonthlyRepaymentFrequency(
  product: FineractLoanProduct,
): boolean {
  const code = product.repaymentFrequencyType?.code?.toLowerCase() ?? '';
  const value = product.repaymentFrequencyType?.value?.toLowerCase() ?? '';
  return (
    MONTHLY_REPAYMENT_CODES.has(code) ||
    code.endsWith('.months') ||
    MONTHLY_REPAYMENT_VALUES.has(value)
  );
}

export const MONTHLY_INTEREST_CODES = new Set(['interest.month']);

export function isMonthlyInterestFrequency(
  product: FineractLoanProduct,
): boolean {
  const code = product.interestRateFrequencyType?.code?.toLowerCase() ?? '';
  const value = product.interestRateFrequencyType?.value?.toLowerCase() ?? '';
  return (
    MONTHLY_INTEREST_CODES.has(code) ||
    code.endsWith('.months') ||
    value.includes('month')
  );
}

export function scheduleFeeAmount(schedule: FineractLoanSchedule): number {
  const summaryFees = [
    schedule.totalFeeChargesCharged,
    schedule.totalFeeChargesDue,
  ]
    .filter((v): v is number => v != null)
    .map(Number);
  if (summaryFees.length > 0) return Math.max(...summaryFees);
  return (schedule.periods ?? []).reduce(
    (total, p) => total + Number(p.feeChargesDue ?? 0),
    0,
  );
}

export function scheduleTotalRepayment(
  schedule: FineractLoanSchedule,
  principal: number,
  interest: number,
  fees: number,
): number {
  const base = principal + interest;
  const expected = Number(schedule.totalRepaymentExpected ?? 0);
  return expected >= base + fees - 0.01 ? expected : base + fees;
}

export function productChargesForSchedule(product: FineractLoanProduct) {
  return (product.charges ?? [])
    .filter(
      (c) =>
        c.id != null &&
        !c.penalty &&
        !c.name?.toLowerCase().includes('platform service fee'),
    )
    .map((c) => ({
      chargeId: c.id,
      amount: Number(c.amount ?? c.amountOrPercentage ?? 0),
      chargeTimeType: c.chargeTimeType?.id,
      chargeCalculationType: c.chargeCalculationType?.id,
      chargePaymentMode: c.chargePaymentMode?.id,
    }))
    .filter((c) => c.chargeTimeType != null && c.chargeCalculationType != null);
}
