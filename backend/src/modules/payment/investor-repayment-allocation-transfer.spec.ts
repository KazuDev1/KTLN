import { toDecimal128 } from '@common/utils/decimal.util';
import { memoryModel } from './financial-test.fixture';
import { InvestorRepaymentAllocationService } from './investor-repayment-allocation.service';

async function setupTransfer() {
  const loans = memoryModel();
  const investments = memoryModel();
  const payments = memoryModel();
  const loanId = 'loan-1';
  await loans.create({ id: loanId, currency: 'VND', status: 'ACTIVE' });
  const seller = await investments.create({
    id: 'seller-original-position',
    loanId,
    investorId: 'seller-1',
    amount: toDecimal128(40_000_000),
    principalReturned: toDecimal128(18_000_000),
    interestReceived: toDecimal128(1_200_000),
    transferredPrincipal: toDecimal128(22_000_000),
    status: 'TRANSFERRED',
  });
  const buyer = await investments.create({
    id: 'buyer-transfer-position',
    loanId,
    transferOriginId: seller.id,
    sourceSavingsAccountId: 'buyer-savings',
    investorId: 'buyer-1',
    amount: toDecimal128(22_000_000),
    principalReturned: toDecimal128(0),
    interestReceived: toDecimal128(0),
    status: 'ACTIVE',
  });
  const repayment = await payments.create({
    id: 'repayment-1',
    loanId,
    type: 'REPAYMENT',
    status: 'COMPLETED',
    allocationStatus: 'PENDING',
    principalAmount: toDecimal128(5_000_000),
    interestAmount: toDecimal128(500_000),
    fineractRepaymentTransactionId: 'provider-repayment-1',
    settlementAllocations: null,
  });
  const movement = {
    id: 'movement-1',
    status: 'COMPLETED',
    providerReference: 'transfer-1',
  };
  const financialMovements = {
    createPending: jest.fn().mockResolvedValue({ id: movement.id }),
    execute: jest.fn().mockResolvedValue({ completed: true, movement }),
    get: jest.fn().mockResolvedValue(movement),
  };
  const subject = new InvestorRepaymentAllocationService(
    payments,
    investments,
    loans,
    {} as any,
    {
      getSavingsAccount: async (id: string) => ({ id }),
      getSettlementSavingsAccountId: () => 'custody',
    } as any,
    financialMovements as any,
    {
      runInTransaction: (fn: (session: null) => Promise<unknown>) => fn(null),
    } as any,
  );
  return { subject, repayment, payments, seller, buyer, financialMovements };
}

describe('repayment allocation after investor transfer', () => {
  it('pays only the active buyer once and preserves seller history', async () => {
    const { subject, repayment, seller, buyer, payments, financialMovements } =
      await setupTransfer();

    const result = await subject.allocateForRepayment(repayment);
    expect(result.allocationStatus).toBe('COMPLETED');
    await subject.allocateForRepayment(repayment);

    expect(repayment.settlementAllocations).toEqual([
      expect.objectContaining({
        investmentId: buyer.id,
        beneficiaryInvestorId: buyer.investorId,
        beneficiarySavingsAccountId: buyer.sourceSavingsAccountId,
        principal: '5000000',
        interest: '500000',
        compensation: '0',
      }),
    ]);
    expect(financialMovements.createPending).toHaveBeenCalledWith(
      expect.objectContaining({
        toUserId: buyer.investorId,
        toSavingsAccountId: buyer.sourceSavingsAccountId,
        amount: 5_500_000,
      }),
    );
    expect(financialMovements.execute).toHaveBeenCalledTimes(1);
    expect(financialMovements.get).not.toHaveBeenCalled();
    expect(
      payments.rows.filter(
        (row: { type: string }) => row.type === 'INVESTOR_RETURN',
      ),
    ).toEqual([
      expect.objectContaining({
        userId: buyer.investorId,
        status: 'COMPLETED',
      }),
    ]);
    expect(Number(buyer.principalReturned)).toBe(5_000_000);
    expect(Number(buyer.interestReceived)).toBe(500_000);
    expect(Number(seller.principalReturned)).toBe(18_000_000);
    expect(Number(seller.interestReceived)).toBe(1_200_000);
    expect(seller.status).toBe('TRANSFERRED');
  });

  it('requests reconciliation if the provider completed a transfer but its response was lost', async () => {
    const { subject, repayment, financialMovements, buyer } =
      await setupTransfer();
    financialMovements.execute.mockRejectedValueOnce(new Error('Timeout'));

    const result = await subject.allocateForRepayment(repayment);

    expect(financialMovements.get).toHaveBeenCalledWith(
      'repayment:provider-repayment-1:investment:buyer-transfer-position',
    );
    expect(result.allocationStatus).toBe('RECONCILIATION_REQUIRED');
    expect(Number(buyer.principalReturned)).toBe(0);
    expect(Number(buyer.interestReceived)).toBe(0);
  });
});
