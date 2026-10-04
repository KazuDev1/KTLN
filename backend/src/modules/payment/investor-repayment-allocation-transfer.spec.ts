import { toDecimal128 } from '@common/utils/decimal.util';
import { InvestorRepaymentAllocationService } from './investor-repayment-allocation.service';

const query = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

describe('repayment allocation after investor transfer', () => {
  it('routes all future principal and interest to the active buyer position, keeping seller history intact', async () => {
    const sellerPosition = {
      id: 'seller-original-position',
      investorId: 'seller-1',
      amount: toDecimal128(40_000_000),
      principalReturned: toDecimal128(18_000_000),
      interestReceived: toDecimal128(1_200_000),
      transferredPrincipal: toDecimal128(22_000_000),
      status: 'TRANSFERRED',
    };
    const buyerPosition = {
      id: 'buyer-transfer-position',
      sourceSavingsAccountId: 'buyer-savings',
      investorId: 'buyer-1',
      amount: toDecimal128(22_000_000),
      principalReturned: toDecimal128(0),
      interestReceived: toDecimal128(0),
      status: 'ACTIVE',
    };
    const repayment: any = {
      id: 'repayment-1',
      loanId: 'loan-1',
      type: 'REPAYMENT',
      status: 'COMPLETED',
      allocationStatus: 'PENDING',
      principalAmount: toDecimal128(5_000_000),
      interestAmount: toDecimal128(500_000),
      fineractRepaymentTransactionId: 'provider-repayment-1',
      settlementAllocations: null,
    };
    const payments: any = {
      findOne: jest.fn(() => query(repayment)),
      updateOne: jest.fn((_filter: any, update: any) => {
        if (update.$set?.settlementAllocations) repayment.settlementAllocations = update.$set.settlementAllocations;
        if (update.$set?.allocationStatus) repayment.allocationStatus = update.$set.allocationStatus;
        return query({ modifiedCount: 1 });
      }),
      find: jest.fn(() => ({
        select: jest.fn(() => ({ lean: jest.fn(() => query([
          { investmentId: buyerPosition.id, status: 'COMPLETED' },
        ])) })),
      })),
    };
    const investments: any = {
      find: jest.fn((filter: any) => {
        expect(filter.status).toEqual({ $in: ['CONFIRMED', 'ACTIVE'] });
        return { sort: jest.fn(() => query([buyerPosition])) };
      }),
    };
    const subject = new InvestorRepaymentAllocationService(
      payments,
      investments,
      { findOne: jest.fn(() => query({ id: 'loan-1', currency: 'VND', status: 'ACTIVE' })), findOneAndUpdate: jest.fn(() => query({ id: 'loan-1' })), updateOne: jest.fn(() => query({ modifiedCount: 1 })) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const payouts: Array<{ investorId: string; principal: bigint; interest: bigint }> = [];
    (subject as any).settleInvestorReturn = jest.fn(async (_repayment: any, _loan: any, position: any, principal: bigint, interest: bigint) => {
      payouts.push({ investorId: position.investorId, principal, interest });
    });

    await subject.allocateForRepayment(repayment);

    expect(payouts).toEqual([{ investorId: 'buyer-1', principal: 5_000_000n, interest: 500_000n }]);
    expect(repayment.settlementAllocations).toEqual([expect.objectContaining({
      investmentId: 'buyer-transfer-position',
      principal: '5000000',
      interest: '500000',
      compensation: '0',
    })]);
    expect(sellerPosition.principalReturned).toEqual(toDecimal128(18_000_000));
    expect(sellerPosition.interestReceived).toEqual(toDecimal128(1_200_000));
    expect(payouts.some((row) => row.investorId === 'seller-1')).toBe(false);
  });
});
