import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';
import { OverdueServicingService } from './overdue-servicing.service';

function query<T>(value: T) {
  const chain: any = {
    sort: jest.fn(() => chain),
    lean: jest.fn(() => chain),
    exec: jest.fn().mockResolvedValue(value),
  };
  return chain;
}

describe('OverdueServicingService', () => {
  it('retries projected Fineract charges after the installment has been paid', async () => {
    const externalId = 'overdue:loan-1:1:2026-01-02';
    const pendingCharge = {
      id: 'ledger-1',
      loanId: 'loan-1',
      borrowerId: 'borrower-1',
      installmentNumber: 1,
      asOfDate: new Date('2026-01-02T00:00:00.000Z'),
      accruedDelta: 10,
      accruedAmount: 10,
      overduePrincipalInterest: 10,
      lateInterestOnUnpaidInterest: 0,
      overduePrincipalInterestExact: 10,
      lateInterestOnUnpaidInterestExact: 0,
      accrualDays: 1,
      originalOverdueBase: 1_100_000,
      collectionStatus: 'PROJECTED',
      fineractExternalId: externalId,
    };
    const ledger = {
      find: jest
        .fn()
        .mockReturnValueOnce(query([pendingCharge]))
        .mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(true)),
      findOneAndUpdate: jest.fn(() =>
        query({ ...pendingCharge, collectionStatus: 'POSTING' }),
      ),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const fineract = {
      listLoanCharges: jest.fn().mockResolvedValue([]),
      getOverdueChargeId: jest.fn().mockReturnValue('2'),
      listCharges: jest.fn().mockResolvedValue([
        { id: 2, penalty: true, active: true },
      ]),
      createLoanCharge: jest.fn().mockResolvedValue({
        id: 200,
        externalId,
        amount: 10,
        amountOutstanding: 10,
      }),
    };
    const service = new OverdueServicingService(
      ledger as any,
      { getOverdueConfiguration: jest.fn() } as any,
      { applyTierTransition: jest.fn() } as any,
      { createOnce: jest.fn() } as any,
      fineract as any,
    );
    const loan: any = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      fineractLoanId: 'core-loan-1',
      status: 'OVERDUE',
      repaymentStatus: 'DEFAULTED',
      annualInterestRate: 12,
      overduePolicySnapshot: DEFAULT_OVERDUE_CONFIGURATION,
      overdueAccrualEffectiveAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const coreLoan: any = {
      repaymentSchedule: {
        periods: [
          {
            period: 1,
            dueDate: [2026, 1, 1],
            principalDue: 1_000_000,
            interestDue: 100_000,
            principalPaid: 1_000_000,
            interestPaid: 100_000,
          },
        ],
      },
    };

    const projection = await service.reconcile(
      loan,
      coreLoan,
      new Date('2026-01-03T12:00:00.000Z'),
    );

    expect(projection.remainingOverdueCharges).toBe(10);
    expect(projection.unpostedOverdueCharges).toBe(10);
    expect(fineract.createLoanCharge).toHaveBeenCalledWith('core-loan-1', {
      chargeId: '2',
      amount: 10,
      dueDate: '1 January 2026',
      externalId,
    });
    expect(ledger.updateOne).toHaveBeenCalledWith(
      { id: 'ledger-1', collectionStatus: 'POSTING' },
      expect.objectContaining({
        $set: expect.objectContaining({
          collectionStatus: 'POSTED',
          fineractChargeId: 200,
          outstandingAmount: 10,
        }),
      }),
    );
  });

  it('uses an explicitly configured charge when Fineract hides its definition from list reads', async () => {
    const externalId = 'overdue:loan-1:1:2026-01-02';
    const pendingCharge = {
      id: 'ledger-1',
      loanId: 'loan-1',
      borrowerId: 'borrower-1',
      installmentNumber: 1,
      asOfDate: new Date('2026-01-02T00:00:00.000Z'),
      accruedDelta: 10,
      accruedAmount: 10,
      overduePrincipalInterest: 10,
      lateInterestOnUnpaidInterest: 0,
      overduePrincipalInterestExact: 10,
      lateInterestOnUnpaidInterestExact: 0,
      accrualDays: 1,
      originalOverdueBase: 1_100_000,
      collectionStatus: 'PROJECTED',
      fineractExternalId: externalId,
    };
    const ledger = {
      find: jest.fn().mockReturnValueOnce(query([pendingCharge])).mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(true)),
      findOneAndUpdate: jest.fn(() => query({ ...pendingCharge, collectionStatus: 'POSTING' })),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const fineract = {
      listLoanCharges: jest.fn().mockResolvedValue([]),
      getOverdueChargeId: jest.fn().mockReturnValue('2'),
      listCharges: jest.fn().mockResolvedValue([]),
      createLoanCharge: jest.fn().mockResolvedValue({
        id: 200,
        externalId,
        amount: 10,
        amountOutstanding: 10,
      }),
    };
    const service = new OverdueServicingService(
      ledger as any,
      { getOverdueConfiguration: jest.fn() } as any,
      { applyTierTransition: jest.fn() } as any,
      { createOnce: jest.fn() } as any,
      fineract as any,
    );
    const loan: any = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      fineractLoanId: 'core-loan-1',
      status: 'OVERDUE',
      repaymentStatus: 'ACTIVE',
      annualInterestRate: 12,
      overduePolicySnapshot: DEFAULT_OVERDUE_CONFIGURATION,
      overdueAccrualEffectiveAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const coreLoan: any = {
      repaymentSchedule: {
        periods: [{
          period: 1,
          dueDate: [2026, 1, 1],
          principalDue: 1_000_000,
          interestDue: 100_000,
          principalPaid: 1_000_000,
          interestPaid: 100_000,
        }],
      },
    };

    await service.reconcile(loan, coreLoan, new Date('2026-01-03T12:00:00.000Z'));

    expect(fineract.createLoanCharge).toHaveBeenCalledWith('core-loan-1', {
      chargeId: '2',
      amount: 10,
      dueDate: '1 January 2026',
      externalId,
    });
  });
});
