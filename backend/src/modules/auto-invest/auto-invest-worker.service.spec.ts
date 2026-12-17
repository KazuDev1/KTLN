import { AutoInvestWorkerService } from './auto-invest-worker.service';
import { toDecimal128 } from '@common/utils/decimal.util';

const baseLoan = {
  aiRiskLevel: 'LOW',
  amount: toDecimal128(1_000_000),
  approvedAt: new Date('2026-01-01T00:00:00.000Z'),
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  fundedAmount: toDecimal128(0),
  reservedFundingAmount: toDecimal128(0),
};

function loanQuery(loans: Array<Record<string, unknown>>) {
  return {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(loans),
  };
}

describe('AutoInvestWorkerService', () => {
  type TestableWorker = {
    running: boolean;
    tick(): Promise<void>;
  };

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('continues with the next loan when one loan fails', async () => {
    const loans = {
      find: jest.fn().mockReturnValue(
        loanQuery([
          { ...baseLoan, id: 'loan-1' },
          { ...baseLoan, id: 'loan-2' },
        ]),
      ),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      }),
    };
    const matching = {
      matchLoan: jest
        .fn()
        .mockRejectedValueOnce(new Error('provider failed'))
        .mockResolvedValueOnce([]),
    };
    const service = new AutoInvestWorkerService(loans as any, matching as any);
    const worker = service as unknown as TestableWorker;

    await worker.tick();

    expect(matching.matchLoan).toHaveBeenCalledTimes(2);
    expect(matching.matchLoan).toHaveBeenNthCalledWith(2, 'loan-2');
    expect(worker.running).toBe(false);
  });

  it('does not start another tick while the worker is running', async () => {
    const loans = {
      find: jest.fn(),
    };
    const matching = { matchLoan: jest.fn() };
    const service = new AutoInvestWorkerService(loans as any, matching as any);
    const worker = service as unknown as TestableWorker;
    worker.running = true;

    await worker.tick();

    expect(loans.find).not.toHaveBeenCalled();
    expect(matching.matchLoan).not.toHaveBeenCalled();
    expect(worker.running).toBe(true);
  });

  it('stops accepting new loans after the soft time budget', async () => {
    const loans = {
      find: jest.fn().mockReturnValue(
        loanQuery([
          { ...baseLoan, id: 'loan-1' },
          { ...baseLoan, id: 'loan-2' },
        ]),
      ),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      }),
    };
    const matching = { matchLoan: jest.fn().mockResolvedValue([]) };
    const service = new AutoInvestWorkerService(loans as any, matching as any);
    const worker = service as unknown as TestableWorker;
    jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValue(90_000);

    await worker.tick();

    expect(matching.matchLoan).toHaveBeenCalledTimes(1);
    expect(matching.matchLoan).toHaveBeenCalledWith('loan-1');
    expect(worker.running).toBe(false);
  });

  it('orders a near-full loan before risk and FIFO within the scan pool', async () => {
    const loans = {
      find: jest.fn().mockReturnValue(
        loanQuery([
          {
            ...baseLoan,
            aiRiskLevel: 'LOW',
            approvedAt: new Date('2025-01-01T00:00:00.000Z'),
            id: 'loan-low-risk',
          },
          {
            ...baseLoan,
            aiRiskLevel: 'HIGH',
            fundedAmount: toDecimal128(900_000),
            id: 'loan-near-full',
          },
        ]),
      ),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      }),
    };
    const matching = { matchLoan: jest.fn().mockResolvedValue([]) };
    const service = new AutoInvestWorkerService(loans as any, matching as any);
    const worker = service as unknown as TestableWorker;

    await worker.tick();

    expect(matching.matchLoan).toHaveBeenNthCalledWith(1, 'loan-near-full');
    expect(matching.matchLoan).toHaveBeenNthCalledWith(2, 'loan-low-risk');
    expect(loans.updateOne).toHaveBeenCalledTimes(2);
  });

  it('uses risk grade and then approval FIFO outside the near-full bucket', async () => {
    const loans = {
      find: jest.fn().mockReturnValue(
        loanQuery([
          {
            ...baseLoan,
            aiRiskLevel: 'MEDIUM',
            approvedAt: new Date('2024-01-01T00:00:00.000Z'),
            id: 'loan-medium',
          },
          {
            ...baseLoan,
            approvedAt: new Date('2026-01-01T00:00:00.000Z'),
            id: 'loan-low-newer',
          },
          {
            ...baseLoan,
            approvedAt: new Date('2025-01-01T00:00:00.000Z'),
            id: 'loan-low-older',
          },
        ]),
      ),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      }),
    };
    const matching = { matchLoan: jest.fn().mockResolvedValue([]) };
    const service = new AutoInvestWorkerService(loans as any, matching as any);
    const worker = service as unknown as TestableWorker;

    await worker.tick();

    expect(matching.matchLoan).toHaveBeenNthCalledWith(1, 'loan-low-older');
    expect(matching.matchLoan).toHaveBeenNthCalledWith(2, 'loan-low-newer');
    expect(matching.matchLoan).toHaveBeenNthCalledWith(3, 'loan-medium');
  });

  it('excludes expired funding loans and loans without signed application contracts', async () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    jest.useFakeTimers().setSystemTime(now);
    const loans = { find: jest.fn().mockReturnValue(loanQuery([])) };
    const matching = { matchLoan: jest.fn() };
    const service = new AutoInvestWorkerService(loans as any, matching as any);
    const worker = service as unknown as TestableWorker;

    await worker.tick();

    expect(loans.find).toHaveBeenCalledWith({
      status: 'FUNDING',
      fundingStartedAt: { $ne: null },
      fundingExpiresAt: { $gt: now },
      currentApplicationContractId: { $ne: null },
    });
  });
});
