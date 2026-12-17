import { calculateAutoInvestRepaymentCounters } from './investor-repayment-allocation.service';

describe('calculateAutoInvestRepaymentCounters', () => {
  it('reduces active principal as repayments return principal', () => {
    expect(
      calculateAutoInvestRepaymentCounters({
        activePrincipal: 10_000_000n,
        principalReturned: 500_000n,
      }),
    ).toEqual({ activePrincipal: 9_500_000n });
  });

  it('floors active principal at zero if returned principal exceeds tracked balance', () => {
    expect(
      calculateAutoInvestRepaymentCounters({
        activePrincipal: 400_000n,
        principalReturned: 500_000n,
      }),
    ).toEqual({ activePrincipal: 0n });
  });
});
