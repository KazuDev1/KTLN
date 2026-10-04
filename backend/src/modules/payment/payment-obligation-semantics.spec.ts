import { Types } from 'mongoose';
import { paymentSemanticFields } from './payment-obligation-semantics';

describe('historical payment semantic read adapter', () => {
  it('reads persisted Decimal128 and preserves the unclassified provider aggregate', () => {
    const old = {
      penaltyAmount: Types.Decimal128.fromString('1500'),
      interestAmount: Types.Decimal128.fromString('120000'),
    };
    const before = JSON.stringify(old);
    expect(paymentSemanticFields(old)).toMatchObject({
      normalInterest: 120000,
      earlySettlementFee: null,
      chargeBreakdown: {
        overduePrincipalInterest: null,
        lateInterestOnUnpaidInterest: null,
        violationPenalty: null,
        unclassifiedOverdueCharges: 1500,
        componentBasis: 'TRANSACTION',
      },
    });
    expect(JSON.stringify(old)).toBe(before);
  });
  it('reads historical Extended JSON and never treats a missing amount as zero', () => {
    expect(
      paymentSemanticFields({ penaltyAmount: { $numberDecimal: '42' } })
        .chargeBreakdown?.unclassifiedOverdueCharges,
    ).toBe(42);
    expect(paymentSemanticFields({})).toEqual({
      normalInterest: null,
      earlySettlementFee: null,
      chargeBreakdown: null,
    });
  });
  it('keeps the early settlement fee separate from provider charges', () => {
    expect(
      paymentSemanticFields({
        penaltyAmount: 0,
        earlySettlementFeeAmount: '3000000',
      }),
    ).toMatchObject({
      earlySettlementFee: 3000000,
      chargeBreakdown: { overduePrincipalInterest: 0, violationPenalty: 0 },
    });
  });
});
