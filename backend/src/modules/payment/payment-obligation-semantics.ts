import { overdueChargeSemantics } from '../loan/borrower-obligation-semantics';

function money(value: unknown): number | null {
  if (value == null) return null;
  const raw =
    typeof value === 'object' && '$numberDecimal' in value
      ? (value as { $numberDecimal: string }).$numberDecimal
      : String(value);
  const result = Number(raw);
  return Number.isFinite(result) && result >= 0 ? result : null;
}

/** Read adapter only. Historical Mongo Decimal128 fields and their names remain untouched. */
export function paymentSemanticFields(payment: {
  penaltyAmount?: unknown;
  interestAmount?: unknown;
  earlySettlementFeeAmount?: unknown;
}) {
  const aggregate = money(payment.penaltyAmount);
  return {
    normalInterest: money(payment.interestAmount),
    earlySettlementFee: money(payment.earlySettlementFeeAmount),
    chargeBreakdown:
      aggregate === null
        ? null
        : {
            ...overdueChargeSemantics(aggregate),
            componentBasis: 'TRANSACTION' as const,
          },
  };
}
