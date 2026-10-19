import { calculateAutoInvestRepaymentCounters } from './investor-repayment-allocation.service';

describe('calculateAutoInvestRepaymentCounters', () => {
  it('reduces active principal but does not recycle repayments when reinvestment is off', () => {
    expect(
      calculateAutoInvestRepaymentCounters({
        activePrincipal: 10_000_000n,
        autoReinvest: false,
        eligibleAmount: 0n,
        interestReturned: 100_000n,
        principalReturned: 500_000n,
        reservedAmount: 0n,
        totalBudget: 10_000_000n,
      }),
    ).toEqual({ activePrincipal: 9_500_000n, eligibleAmount: 0n });
  });

  it('recycles principal and interest without exceeding remaining capacity', () => {
    expect(
      calculateAutoInvestRepaymentCounters({
        activePrincipal: 10_000_000n,
        autoReinvest: true,
        eligibleAmount: 0n,
        interestReturned: 100_000n,
        principalReturned: 500_000n,
        reservedAmount: 0n,
        totalBudget: 10_000_000n,
      }),
    ).toEqual({ activePrincipal: 9_500_000n, eligibleAmount: 500_000n });
  });

  it('accounts for money already reserved by the matching worker', () => {
    expect(
      calculateAutoInvestRepaymentCounters({
        activePrincipal: 8_000_000n,
        autoReinvest: true,
        eligibleAmount: 1_000_000n,
        interestReturned: 100_000n,
        principalReturned: 500_000n,
        reservedAmount: 1_000_000n,
        totalBudget: 10_000_000n,
      }),
    ).toEqual({ activePrincipal: 7_500_000n, eligibleAmount: 1_500_000n });
  });

  it('does not recycle repayments while the reduced budget is still exceeded', () => {
    expect(
      calculateAutoInvestRepaymentCounters({
        activePrincipal: 10_000_000n,
        autoReinvest: true,
        eligibleAmount: 0n,
        interestReturned: 100_000n,
        principalReturned: 1_000_000n,
        reservedAmount: 0n,
        totalBudget: 8_000_000n,
      }),
    ).toEqual({ activePrincipal: 9_000_000n, eligibleAmount: 0n });
  });

  it('only recycles the capacity available under a reduced budget', () => {
    expect(
      calculateAutoInvestRepaymentCounters({
        activePrincipal: 9_000_000n,
        autoReinvest: true,
        eligibleAmount: 0n,
        interestReturned: 100_000n,
        principalReturned: 2_000_000n,
        reservedAmount: 0n,
        totalBudget: 8_000_000n,
      }),
    ).toEqual({ activePrincipal: 7_000_000n, eligibleAmount: 1_000_000n });
  });
});
