import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { FineractService } from '@modules/fineract/fineract.service';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { LoanRepaymentReconciliationService } from './loan-repayment-reconciliation.service';

describe('Loan repayment reconciliation', () => {
  const transaction = {
    id: 41,
    externalId: 'key',
    amount: 100,
    principalPortion: 90,
    interestPortion: 10,
  };
  const payment = () =>
    Object.assign(new Payment(), {
      id: 'p',
      idempotencyKey: 'key',
      principalAmount: null,
      interestAmount: null,
    });
  const listLoanTransactions = jest.fn();
  const exec = jest.fn();
  const updateOne = jest.fn(() => ({ exec }));
  let service: LoanRepaymentReconciliationService;

  beforeEach(async () => {
    jest.clearAllMocks();
    listLoanTransactions.mockResolvedValue([transaction]);
    exec.mockResolvedValue({ matchedCount: 1 });
    const module = await Test.createTestingModule({
      providers: [
        LoanRepaymentReconciliationService,
        { provide: FineractService, useValue: { listLoanTransactions } },
        { provide: getModelToken(Payment.name), useValue: { updateOne } },
      ],
    }).compile();
    service = module.get(LoanRepaymentReconciliationService);
  });

  it.each([null, undefined, '', false])(
    'rejects missing principal %p instead of converting it to zero',
    (principalPortion) => {
      expect(
        service.extractRepaymentBreakdown({
          amount: 10,
          principalPortion,
          interestPortion: 10,
        }),
      ).toBeNull();
    },
  );

  it('accepts an explicit zero principal in provider changes', () => {
    expect(
      service.extractRepaymentBreakdown({
        changes: {
          transactionId: 8,
          transactionAmount: '10',
          principalPortion: 0,
          interestPortion: 10,
        },
      }),
    ).toMatchObject({ transactionId: '8', principal: 0, interest: 10 });
  });

  it('marks a timeout for reconciliation without inventing an allocation', async () => {
    listLoanTransactions.mockRejectedValueOnce(new Error('timeout'));
    const result = await service.recoverRepaymentBreakdown(payment(), 'loan');
    expect(result.principalAmount).toBeNull();
    expect(updateOne).toHaveBeenCalledWith(
      { id: 'p' },
      { $set: { allocationStatus: 'RECONCILIATION_REQUIRED' } },
    );
    expect(listLoanTransactions).toHaveBeenCalledTimes(1);
  });

  it('propagates a failed write and reconciles a fresh retry against the same provider transaction', async () => {
    exec.mockRejectedValueOnce(new Error('write failed'));
    await expect(
      service.recoverRepaymentBreakdown(payment(), 'loan'),
    ).rejects.toThrow('write failed');
    const saved = await service.recoverRepaymentBreakdown(payment(), 'loan');
    expect(saved.fineractRepaymentTransactionId).toBe('41');
    expect(saved.principalAmount?.toString()).toBe('90');
    expect(saved.interestAmount?.toString()).toBe('10');
    await service.recoverRepaymentBreakdown(saved, 'loan');
    expect(updateOne).toHaveBeenCalledTimes(2);
    expect(listLoanTransactions).toHaveBeenCalledTimes(2);
  });
});
