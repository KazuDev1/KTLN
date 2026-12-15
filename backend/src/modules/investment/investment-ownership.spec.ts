import { toDecimal128 } from '@common/utils/decimal.util';
import {
  decimalFromCents,
  outstandingOwnershipCents,
  outstandingOwnershipVnd,
} from './investment-ownership';

describe('investment ownership', () => {
  it('calculates a seller full-exit quote from the remaining principal', () => {
    expect(
      outstandingOwnershipCents({
        amount: toDecimal128(40_000_000),
        principalReturned: toDecimal128(18_000_000),
      }),
    ).toBe(2_200_000_000n);
  });

  it('subtracts principal already returned from the transferable amount', () => {
    expect(
      outstandingOwnershipCents({
        amount: '40000000',
        principalReturned: '18000000',
      }),
    ).toBe(2_200_000_000n);
  });

  it('subtracts refunded principal from current ownership', () => {
    expect(
      outstandingOwnershipCents({
        amount: '40000000',
        refundedAmount: '3000000',
      }),
    ).toBe(3_700_000_000n);
  });

  it('subtracts principal previously transferred to another owner', () => {
    expect(
      outstandingOwnershipCents({
        amount: '40000000',
        transferredPrincipal: '22000000',
      }),
    ).toBe(1_800_000_000n);
  });

  it('subtracts all principal reductions exactly once', () => {
    expect(
      outstandingOwnershipCents({
        amount: '40000000',
        principalReturned: '10000000',
        refundedAmount: '2000000',
        transferredPrincipal: '3000000',
      }),
    ).toBe(2_500_000_000n);
  });

  it('exposes negative balances so the service can fail closed instead of clamping them', () => {
    expect(
      outstandingOwnershipCents({
        amount: '1000000',
        principalReturned: '1000001',
      }),
    ).toBe(-100n);
  });

  it('rejects negative and fractional VND ownership in repayment allocation units', () => {
    expect(
      outstandingOwnershipVnd({
        amount: '1000000',
        principalReturned: '1000001',
      }),
    ).toBeNull();
    expect(outstandingOwnershipVnd({ amount: '1000000.50' })).toBeNull();
  });

  it('round trips cents to Decimal128 without converting through floating point', () => {
    expect(decimalFromCents(2_200_000_000n).toString()).toBe('22000000.00');
  });
});
