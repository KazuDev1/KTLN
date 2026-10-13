import {
  acceptanceMode,
  acceptanceMongoOptions,
  acceptanceRequestAllowed,
} from './admin-acceptance';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { AutoInvestWorkerService } from '@modules/auto-invest/auto-invest-worker.service';
import { FundingLifecycleService } from '@modules/loan/funding-lifecycle.service';
import { LoanServicingSyncService } from '@modules/loan/loan-servicing-sync.service';
import { CreditScoringRecoveryService } from '@modules/loan/credit-scoring-recovery.service';

describe('Admin acceptance safety', () => {
  it('disables Mongo DDL only in acceptance, preserving normal defaults', () => {
    expect(acceptanceMongoOptions('off', 'development')).toEqual({
      autoIndex: true,
    });
    expect(acceptanceMongoOptions('off', 'production')).toEqual({
      autoIndex: false,
    });
    expect(acceptanceMongoOptions('read-only', 'development')).toEqual({
      autoIndex: false,
      autoCreate: false,
    });
  });
  it('skips storage bucket initialization without changing normal startup', async () => {
    const original = process.env.ADMIN_ACCEPTANCE_MODE;
    const storage = Object.create(
      ObjectStorageService.prototype,
    ) as ObjectStorageService;
    const initialize = jest.fn().mockResolvedValue(undefined);
    Reflect.set(storage, 'ensurePrivateBucket', initialize);
    try {
      process.env.ADMIN_ACCEPTANCE_MODE = 'read-only';
      await storage.onModuleInit();
      expect(initialize).not.toHaveBeenCalled();
      process.env.ADMIN_ACCEPTANCE_MODE = 'off';
      await storage.onModuleInit();
      expect(initialize).toHaveBeenCalledTimes(3);
    } finally {
      if (original === undefined) delete process.env.ADMIN_ACCEPTANCE_MODE;
      else process.env.ADMIN_ACCEPTANCE_MODE = original;
    }
  });
  it('preserves default production operation and rejects unsafe configuration', () => {
    expect(acceptanceMode({ NODE_ENV: 'production' })).toBe('off');
    expect(() =>
      acceptanceMode({ ADMIN_ACCEPTANCE_MODE: 'invalid' }),
    ).toThrow();
    expect(() =>
      acceptanceMode({
        NODE_ENV: 'production',
        ADMIN_ACCEPTANCE_MODE: 'read-only',
      }),
    ).toThrow();
    expect(() =>
      acceptanceMode({
        ADMIN_ACCEPTANCE_MODE: 'test-metadata',
        MONGODB_DB_NAME: 'p2p_lending',
      }),
    ).toThrow();
    expect(
      acceptanceMode({
        ADMIN_ACCEPTANCE_MODE: 'test-metadata',
        MONGODB_DB_NAME: 'kltn_admin_acceptance_test_123',
      }),
    ).toBe('test-metadata');
  });
  it('allows real staff authentication and reads, but blocks money and dev metadata writes', () => {
    expect(
      acceptanceRequestAllowed('read-only', 'POST', '/api/v1/staff/auth/login'),
    ).toBe(true);
    expect(
      acceptanceRequestAllowed(
        'read-only',
        'GET',
        '/api/v1/staff/workspace/support',
      ),
    ).toBe(true);
    for (const path of [
      '/api/v1/staff/loans/1/approve',
      '/api/v1/staff/workspace/support',
      '/api/v1/payments',
      '/api/v1/staff/reset',
    ]) {
      expect(acceptanceRequestAllowed('read-only', 'POST', path)).toBe(false);
    }
    expect(
      acceptanceRequestAllowed('read-only', 'GET', '/api/v1/borrower/loans'),
    ).toBe(false);
    expect(
      acceptanceRequestAllowed(
        'test-metadata',
        'PATCH',
        '/api/v1/staff/workspace/support/1',
      ),
    ).toBe(true);
    expect(
      acceptanceRequestAllowed(
        'test-metadata',
        'POST',
        '/api/v1/staff/workspace/documents/1/publish',
      ),
    ).toBe(false);
    expect(acceptanceRequestAllowed('off', 'POST', '/api/v1/payments')).toBe(
      true,
    );
  });
  describe.each([
    [AutoInvestWorkerService, 'tick'],
    [FundingLifecycleService, 'runWorker'],
    [LoanServicingSyncService, 'run'],
    [CreditScoringRecoveryService, 'run'],
  ] as const)('%s startup', (Worker, entry) => {
    const original = process.env.ADMIN_ACCEPTANCE_MODE;
    const originalDatabase = process.env.MONGODB_DB_NAME;
    afterEach(() => {
      if (original === undefined) delete process.env.ADMIN_ACCEPTANCE_MODE;
      else process.env.ADMIN_ACCEPTANCE_MODE = original;
      if (originalDatabase === undefined) delete process.env.MONGODB_DB_NAME;
      else process.env.MONGODB_DB_NAME = originalDatabase;
      jest.useRealTimers();
      jest.restoreAllMocks();
    });
    it.each(['read-only', 'test-metadata', 'off'])(
      'checks %s against actual lifecycle hook',
      (mode) => {
        process.env.ADMIN_ACCEPTANCE_MODE = mode;
        if (mode === 'test-metadata')
          process.env.MONGODB_DB_NAME = 'kltn_admin_acceptance_test_unit';
        jest.useFakeTimers();
        const interval = jest.spyOn(global, 'setInterval');
        const worker = Object.create(Worker.prototype) as InstanceType<
          typeof Worker
        >;
        const run = jest.fn().mockResolvedValue(undefined);
        const recovery = jest
          .fn()
          .mockResolvedValue({ evaluated: 0, failed: 0 });
        Reflect.set(worker, entry, run);
        Reflect.set(worker, 'logger', {
          warn: jest.fn(),
          log: jest.fn(),
          error: jest.fn(),
        });
        Reflect.set(worker, 'config', { get: () => undefined });
        Reflect.set(worker, 'loans', {
          reconcileLegacyDisbursementDecisions: recovery,
        });
        worker.onModuleInit();
        expect(interval).toHaveBeenCalledTimes(mode === 'off' ? 1 : 0);
        if (Worker === LoanServicingSyncService)
          expect(recovery).toHaveBeenCalledTimes(mode === 'off' ? 1 : 0);
        else expect(run).toHaveBeenCalledTimes(mode === 'off' ? 1 : 0);
        worker.onModuleDestroy();
      },
    );
  });
});
