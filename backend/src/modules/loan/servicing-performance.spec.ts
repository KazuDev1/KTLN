import { createLoanFixture } from './loan-test-fixture';
import { LoanServicingSyncService } from './loan-servicing-sync.service';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { EventEmitter } from 'node:events';

async function fixture() {
  const loan = {
    id: 'L',
    borrowerId: 'B',
    fineractLoanId: 'F',
    status: 'ACTIVE',
    save: jest.fn(),
  };
  const profile = { debtGroup: 4, debtGroupVerificationPending: false };
  const getLoan = jest.fn().mockResolvedValue({
    summary: { daysInArrears: 0, principalOutstanding: 100 },
    repaymentSchedule: {
      periods: [
        { period: 1, dueDate: [2030, 1, 1], principalDue: 100, interestDue: 5 },
      ],
    },
  });
  const find = jest.fn(() => ({
    lean() {
      return this;
    },
    select() {
      return this;
    },
    sort() {
      return this;
    },
    cursor: () => [loan],
    exec: async () => [loan],
  }));
  const { service } = await createLoanFixture({
    loans: { find, findOne: () => ({ exec: async () => loan }) },
    profiles: {
      find: () => ({
        select() {
          return this;
        },
        lean() {
          return this;
        },
        cursor: () => [],
      }),
      updateOne: (_filter: unknown, { $set }: { $set: object }) => ({
        exec: async () => {
          Object.assign(profile, $set);
          return { matchedCount: 1 };
        },
      }),
    },
    fineract: { getLoan },
  });
  return { service, loan, profile, getLoan, find };
}

it('shares the Fineract read across schedule, debt group and servicing', async () => {
  const { service, getLoan, loan, profile, find } = await fixture();
  expect(await service.syncOpenLoanServicing()).toMatchObject({
    synced: 1,
    failed: 0,
    debtGroupFailures: 0,
  });
  expect(getLoan).toHaveBeenCalledTimes(1);
  expect(profile.debtGroup).toBe(1);
  expect(loan).toMatchObject({
    servicingSummary: {
      remainingTotal: 105,
      nextInstallment: { remainingTotal: 105 },
    },
  });
  expect(find).toHaveBeenCalledWith(
    expect.objectContaining({
      $or: expect.arrayContaining([
        {
          status: 'COMPLETED',
          fineractLoanId: { $type: 'string' },
          servicingScheduleSyncedAt: { $lt: expect.any(Date) },
        },
      ]),
    }),
  );
});

it('counts provider failures without replacing the last debt group', async () => {
  const { service, getLoan, profile } = await fixture();
  getLoan.mockRejectedValue(new Error('timeout'));
  expect(await service.syncOpenLoanServicing()).toMatchObject({
    scanned: 1,
    synced: 0,
    failed: 1,
    skipped: 0,
    debtGroupFailures: 1,
  });
  expect(getLoan).toHaveBeenCalledTimes(1);
  expect(profile.debtGroupVerificationPending).toBe(true);
  expect(profile.debtGroup).toBe(4);
});

it('stops before processing the next loan after loss of ownership', async () => {
  const { service, getLoan } = await fixture();
  await expect(service.syncOpenLoanServicing(() => false)).rejects.toThrow(
    'lease expired',
  );
  expect(getLoan).not.toHaveBeenCalled();
});

it('skips a tick if another process owns the servicing lease', async () => {
  const syncOpenLoanServicing = jest.fn();
  const updateOne = jest.fn().mockRejectedValue({ code: 11000 });
  const worker = new LoanServicingSyncService(
    { syncOpenLoanServicing } as any,
    {} as any,
    { db: { collection: () => ({ updateOne }) } } as any,
  );
  await worker['run']();
  expect(updateOne).toHaveBeenCalledTimes(1);
  expect(syncOpenLoanServicing).not.toHaveBeenCalled();
});

it('shares a topology probe until disconnect, including concurrent sessions', async () => {
  const command = jest.fn().mockResolvedValue({ setName: 'test' });
  const session = {
    withTransaction: (fn: () => unknown) => fn(),
    endSession: jest.fn(),
  };
  const connection = Object.assign(new EventEmitter(), {
    db: { admin: () => ({ command }) },
    startSession: async () => session,
  });
  const tx = new TransactionManagerService(connection as any);
  const run = () => tx.runInTransaction(async () => 42);
  expect(await Promise.all([run(), run()])).toEqual([42, 42]);
  expect(command).toHaveBeenCalledTimes(1);
  connection.emit('disconnected');
  await run();
  expect(command).toHaveBeenCalledTimes(2);
});
