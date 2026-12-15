import { createTestService } from '@common/service-test.fixture';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import 'reflect-metadata';
import { INVESTMENT_READ_PROVIDERS } from './investment-read.providers';
import { InvestmentService } from './investment.service';
describe('staff funding retry guards', () => {
  async function setup(
    investmentStatus: string,
    loanStatus: string,
    options?: { fundingState?: string; refundState?: string },
  ) {
    const requeue = jest.fn();
    const createPending = jest.fn();
    const service = await createTestService(
      InvestmentService,
      {
        Investment: {
          findOne: () => ({
            exec: async () => ({
              id: 'investment-1',
              loanId: 'loan-1',
              status: investmentStatus,
              fundingState: options?.fundingState ?? 'CONFIRMED',
              refundState: options?.refundState ?? 'NONE',
              fundingIdempotencyKey: 'key-1',
              sourceSavingsAccountId: 'savings-1',
            }),
          }),
        },
        Loan: {
          findOne: () => ({
            exec: async () => ({ id: 'loan-1', status: loanStatus }),
          }),
        },
      },
      [
        ...INVESTMENT_READ_PROVIDERS,
        ...[
          { provide: FinancialMovementService, useValue: { createPending } },
          {
            provide: TransactionManagerService,
            useValue: { runInTransaction: requeue },
          },
        ],
      ],
    );
    return { service, requeue, createPending };
  }
  it.each(['CANCELLED', 'TRANSFERRED'])(
    'does not retry a %s position',
    async (status) => {
      const { service, requeue, createPending } = await setup(
        status,
        'FUNDING',
      );
      await expect(
        service.retryFunding('investment-1', 'staff-1'),
      ).rejects.toThrow();
      expect(requeue).not.toHaveBeenCalled();
      expect(createPending).not.toHaveBeenCalled();
    },
  );
  it.each(['STOPPED', 'COMPLETED'])(
    'does not requeue failed funding on a %s loan',
    async (status) => {
      const { service, requeue, createPending } = await setup(
        'CANCELLED',
        status,
        {
          fundingState: 'FAILED',
        },
      );
      await expect(
        service.retryFunding('investment-1', 'staff-1'),
      ).rejects.toThrow();
      expect(requeue).not.toHaveBeenCalled();
      expect(createPending).not.toHaveBeenCalled();
    },
  );
  it('keeps confirmed-funding retries idempotent after loan activation', async () => {
    const { service, createPending } = await setup('CONFIRMED', 'ACTIVE', {
      fundingState: 'CONFIRMED',
    });
    await expect(
      service.retryFunding('investment-1', 'staff-1'),
    ).resolves.toMatchObject({ status: 'CONFIRMED' });
    expect(createPending).not.toHaveBeenCalled();
  });
});
