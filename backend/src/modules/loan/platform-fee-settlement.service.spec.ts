import { toDecimal128 } from '@common/utils/decimal.util';
import { PlatformFeeSettlementService } from './platform-fee-settlement.service';

describe('PlatformFeeSettlementService', () => {
  let service: PlatformFeeSettlementService;
  let ledger: any;
  let ledgerCreates: jest.Mock;
  let pending: Map<string, any>;
  let providerTransferCount: Map<string, number>;
  let failOnce: string | null;
  let movements: any;

  const loan = () =>
    ({
      id: 'loan-1',
      borrowerId: 'borrower-1',
      amount: toDecimal128(100_000_000),
      acceptedPlatformFee: toDecimal128(1_500_000),
      currency: 'VND',
      fineractLoanId: 'fineract-1',
      status: 'FUNDED',
    }) as any;

  beforeEach(() => {
    ledger = null;
    ledgerCreates = jest.fn(async (input) => {
      ledger = { ...input, save: jest.fn(async () => ledger) };
      return ledger;
    });
    pending = new Map();
    providerTransferCount = new Map();
    failOnce = null;
    movements = {
      createPending: jest.fn(async (input) => {
        if (!pending.has(input.idempotencyKey)) {
          pending.set(input.idempotencyKey, {
            ...input,
            status: 'PENDING',
            fineractTransactionId: null,
          });
        }
        return pending.get(input.idempotencyKey);
      }),
      execute: jest.fn(async (key) => {
        const movement = pending.get(key);
        if (failOnce === key) {
          failOnce = null;
          movement.status = 'FAILED';
          throw new Error('provider timeout');
        }
        if (movement.status !== 'COMPLETED') {
          movement.status = 'COMPLETED';
          movement.fineractTransactionId = `tx-${key}`;
          providerTransferCount.set(
            key,
            (providerTransferCount.get(key) ?? 0) + 1,
          );
        }
        return { completed: true, movement };
      }),
      get: jest.fn(async (key) => pending.get(key) ?? null),
    };
    const transactionModel = {
      create: ledgerCreates,
      findOne: jest.fn(() => ({ exec: async () => ledger })),
      updateOne: jest.fn(() => ({ exec: async () => ({ modifiedCount: 1 }) })),
    };
    const fineract = {
      getPlatformRevenueSavingsAccountId: jest
        .fn()
        .mockReturnValue('platform-account'),
      getPlatformFeeChargeId: jest.fn().mockReturnValue('1'),
      getSettlementSavingsAccountId: jest
        .fn()
        .mockReturnValue('custody-account'),
    };
    service = new PlatformFeeSettlementService(
      transactionModel as any,
      fineract as any,
      movements,
    );
  });

  it('does not create a fee ledger or move funds for a cancelled loan', async () => {
    await expect(
      service.settle({ ...loan(), status: 'CANCELLED' }, 'borrower-account'),
    ).rejects.toThrow('Loan must be in FUNDED state to disburse');
    expect(ledgerCreates).not.toHaveBeenCalled();
    expect(movements.createPending).not.toHaveBeenCalled();
  });

  it('splits gross custody funds, creates one ledger row and uses stable keys', async () => {
    const currentLoan = loan();
    await service.settle(currentLoan, 'borrower-account');
    expect(movements.createPending).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        amount: 98_500_000,
        idempotencyKey: 'DISBURSEMENT:loan-1:BORROWER',
        fromSavingsAccountId: 'custody-account',
        toSavingsAccountId: 'borrower-account',
        type: 'BORROWER_DISBURSEMENT',
      }),
    );
    expect(movements.createPending).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        amount: 1_500_000,
        idempotencyKey: 'PLATFORM_FEE:loan-1',
        fromSavingsAccountId: 'custody-account',
        toSavingsAccountId: 'platform-account',
        type: 'PLATFORM_FEE_COLLECTION',
      }),
    );
    expect(currentLoan.amount.toString()).toBe('100000000.00');
    expect(ledgerCreates).toHaveBeenCalledTimes(1);
    expect(ledger.status).toBe('POSTED');
    expect(ledger.externalTransactionId).toBe('tx-PLATFORM_FEE:loan-1');
    await service.settle(currentLoan, 'borrower-account');
    expect(ledgerCreates).toHaveBeenCalledTimes(1);
    expect([...providerTransferCount.values()].reduce((a, b) => a + b, 0)).toBe(
      2,
    );
  });

  it('marks a one-sided posting for reconciliation and retries without double transfer', async () => {
    failOnce = 'PLATFORM_FEE:loan-1';
    await expect(service.settle(loan(), 'borrower-account')).rejects.toThrow(
      'Financial transfer requires reconciliation before retry',
    );
    expect(ledger.status).toBe('RECONCILIATION_REQUIRED');
    expect(providerTransferCount.get('DISBURSEMENT:loan-1:BORROWER')).toBe(1);
    await service.settle(loan(), 'borrower-account');
    expect(ledger.status).toBe('POSTED');
    expect(providerTransferCount.get('DISBURSEMENT:loan-1:BORROWER')).toBe(1);
    expect(providerTransferCount.get('PLATFORM_FEE:loan-1')).toBe(1);
  });
});
