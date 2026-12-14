import { RefundBatch } from '@modules/investment/schemas/refund-batch.schema';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { S3Client } from '@aws-sdk/client-s3';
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
    const storage = new ObjectStorageService(
      new ConfigService({
        storage: {
          ekycBucket: 'ekyc',
          contractBucket: 'contracts',
          supportingDocumentBucket: 'support',
          maxSupportingDocumentSizeBytes: 1000,
          maxEkycFileSizeBytes: 1000,
          signedUrlTtlSeconds: 60,
          accessKey: 'test',
          secretKey: 'test',
          endpoint: 'http://127.0.0.1:1',
        },
      }),
    );
    const initialize = jest
      .spyOn(S3Client.prototype, 'send')
      .mockImplementation(jest.fn().mockResolvedValue({}));
    try {
      process.env.ADMIN_ACCEPTANCE_MODE = 'read-only';
      await storage.onModuleInit();
      expect(initialize).not.toHaveBeenCalled();
      process.env.ADMIN_ACCEPTANCE_MODE = 'off';
      await storage.onModuleInit();
      expect(initialize).toHaveBeenCalledTimes(3);
    } finally {
      initialize.mockRestore();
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
    expect(acceptanceRequestAllowed('off', 'POST', '/api/v1/payments')).toBe(
      true,
    );
  });
  describe.each([
    [AutoInvestWorkerService],
    [FundingLifecycleService],
    [LoanServicingSyncService],
    [CreditScoringRecoveryService],
  ] as const)('%s startup', (Worker) => {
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
      async (mode) => {
        process.env.ADMIN_ACCEPTANCE_MODE = mode;
        if (mode === 'test-metadata')
          process.env.MONGODB_DB_NAME = 'kltn_admin_acceptance_test_unit';
        const query = {
          select: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([]),
        };
        const find = jest.fn(() => query);
        const recovery = jest
          .fn()
          .mockResolvedValue({ evaluated: 0, failed: 0 });
        const scoring = jest.fn().mockResolvedValue({ pending: 0, claimed: 0 });
        const module = await Test.createTestingModule({
          providers: [
            Worker,
            { provide: ConfigService, useValue: new ConfigService() },
            { provide: getModelToken(Loan.name), useValue: { find } },
            {
              provide: getModelToken(RefundBatch.name),
              useValue: { find: () => query },
            },
            {
              provide: LoanService,
              useValue: {
                reconcileLegacyDisbursementDecisions: recovery,
                recoverPendingAiScorings: scoring,
              },
            },
          ],
        })
          .useMocker(() => ({}))
          .compile();
        const worker = module.get<InstanceType<typeof Worker>>(Worker);
        jest.useFakeTimers();
        const interval = jest.spyOn(global, 'setInterval');
        worker.onModuleInit();
        expect(interval).toHaveBeenCalledTimes(mode === 'off' ? 1 : 0);
        if (Worker === LoanServicingSyncService)
          expect(recovery).toHaveBeenCalledTimes(mode === 'off' ? 1 : 0);
        else
          expect(
            Worker === CreditScoringRecoveryService ? scoring : find,
          ).toHaveBeenCalledTimes(mode === 'off' ? 1 : 0);
        worker.onModuleDestroy();
      },
    );
  });
});
