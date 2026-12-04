import { BlockchainWorkflowOutboxWorkerService } from './blockchain-workflow-outbox.worker';

describe('BlockchainWorkflowOutboxWorkerService', () => {
  it('processes due outbox entries and prevents concurrent re-entry', async () => {
    let resolveBatch!: (value: number) => void;
    const processPendingOutboxBatch = jest.fn(
      () =>
        new Promise<number>((resolve) => {
          resolveBatch = resolve;
        }),
    );
    const worker = new BlockchainWorkflowOutboxWorkerService({
      processPendingOutboxBatch,
    } as any);

    const first = worker.tick();
    const skippedConcurrent = await worker.tick();
    expect(skippedConcurrent).toBe(0);
    expect(processPendingOutboxBatch).toHaveBeenCalledTimes(1);

    resolveBatch(3);
    expect(await first).toBe(3);
  });
});
