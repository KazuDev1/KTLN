import { AutoInvestWorkerService } from './auto-invest-worker.service';

function loanQuery(loans: Array<{ id: string }>) {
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
    withTimeout<T>(
      operation: Promise<T>,
      timeout: number,
      name: string,
    ): Promise<T>;
  };

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('continues with the next loan when one loan fails', async () => {
    const loans = {
      find: jest
        .fn()
        .mockReturnValue(loanQuery([{ id: 'loan-1' }, { id: 'loan-2' }])),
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

  it('releases the worker after a matching operation times out', async () => {
    const loans = {
      find: jest.fn().mockReturnValue(loanQuery([{ id: 'loan-1' }])),
    };
    const matching = {
      matchLoan: jest.fn().mockReturnValue(new Promise(() => undefined)),
    };
    const service = new AutoInvestWorkerService(loans as any, matching as any);
    const worker = service as unknown as TestableWorker;
    jest
      .spyOn(worker, 'withTimeout')
      .mockImplementation(
        async (operation: Promise<unknown>, _timeout: number, name: string) => {
          if (name.startsWith('loan ')) throw new Error('matching timed out');
          return operation;
        },
      );

    await worker.tick();

    expect(worker.running).toBe(false);
  });
});
