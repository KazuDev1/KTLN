import {
  AnalyticsQueryDto,
  csvCell,
  resolvePeriod,
} from './analytics-query.dto';
import { StaffAnalyticsService } from './staff-analytics.service';
import { StaffAnalyticsController } from './staff-analytics.controller';
import { PrincipalTypeGuard } from '@common/guards/principal-type.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { Permission } from '@common/constants/permission.constant';
import { createConnection, Connection, Types } from 'mongoose';
import { config } from 'dotenv';
import { JobMonitorService } from '@modules/job-monitor/job-monitor.service';
import { resolve } from 'path';

describe('Analytics dates and CSV security', () => {
  it('uses VN midnight and an exclusive next-day boundary', () => {
    const period = resolvePeriod(
      Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-01',
        to: '2026-10-11',
      }),
      new Date('2026-10-11T04:00:00Z'),
    );
    expect(period.start.toISOString()).toBe('2026-09-30T17:00:00.000Z');
    expect(period.end.toISOString()).toBe('2026-10-11T17:00:00.000Z');
  });
  it.each([
    { from: '2026-02-30', to: '2026-03-01' },
    { from: '2026-10-12', to: '2026-10-11' },
    { from: '2025-01-01', to: '2026-10-11' },
  ])('rejects invalid or unbounded ranges %j', (input) =>
    expect(() =>
      resolvePeriod(
        Object.assign(new AnalyticsQueryDto(), input),
        new Date('2026-10-11T04:00:00Z'),
      ),
    ).toThrow(),
  );
  it.each(['=SUM(A1)', '+cmd', '-2+3', '@cmd', '\t=HYPERLINK("x")'])(
    'neutralizes spreadsheet formula %s',
    (value) => expect(csvCell(value).startsWith('"\'')).toBe(true),
  );
  it('escapes quotes and preserves decimal text', () => {
    expect(csvCell('12.34')).toBe('"12.34"');
    expect(csvCell('a"b')).toBe('"a""b"');
  });
});

describe('Analytics RBAC', () => {
  const reflector = new Reflector();
  function context(
    handler: keyof StaffAnalyticsController,
    actorType: string,
    permissions: Permission[],
  ) {
    return {
      getHandler: () => StaffAnalyticsController.prototype[handler],
      getClass: () => StaffAnalyticsController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { actorType, permissions } }),
      }),
    } as unknown as ExecutionContext;
  }
  it('rejects app users even with financial permission', () =>
    expect(() =>
      new PrincipalTypeGuard(reflector).canActivate(
        context('overview', 'APP_USER', [Permission.FINANCIAL_DATA_READ]),
      ),
    ).toThrow());
  it('allows financial staff read and rejects staff without permission', () => {
    expect(
      new PermissionsGuard(reflector).canActivate(
        context('overview', 'STAFF', [Permission.FINANCIAL_DATA_READ]),
      ),
    ).toBe(true);
    expect(() =>
      new PermissionsGuard(reflector).canActivate(
        context('overview', 'STAFF', []),
      ),
    ).toThrow();
  });
  it.each(['monitoring', 'policies'] as const)(
    'restricts %s to system permission',
    (handler) =>
      expect(() =>
        new PermissionsGuard(reflector).canActivate(
          context(handler, 'STAFF', [Permission.FINANCIAL_DATA_READ]),
        ),
      ).toThrow(),
  );
});

config({ path: resolve(process.cwd(), '.env'), quiet: true });
describe('Unavailable sources and bounded export', () => {
  it('returns unknown metrics and section errors when Mongo reads fail', async () => {
    const connection = {
      db: {
        collection: () => {
          throw new Error('READ_UNAVAILABLE');
        },
      },
    } as unknown as Connection;
    const data = await new StaffAnalyticsService(connection).overview(
      new AnalyticsQueryDto(),
    );
    expect(data.metrics.length).toBeGreaterThan(10);
    expect(
      data.metrics.every(
        (item) => item.value === null && item.status === 'UNAVAILABLE',
      ),
    ).toBe(true);
    expect(data.sections.cashflow).toBe('UNAVAILABLE');
  });
  it('rejects over-limit export before creating a data cursor', async () => {
    const service = new StaffAnalyticsService({} as Connection);
    jest
      .spyOn(service as any, 'aggregate')
      .mockResolvedValue([{ count: 50001 }]);
    await expect(
      service.exportCursor('loans', new AnalyticsQueryDto()),
    ).rejects.toThrow('50,000');
  });
});
const realDatabase =
  process.env.ANALYTICS_MONGO_TEST === '1' ? describe : describe.skip;
realDatabase(
  'Real Mongo analytics in a new isolated database (never dev writes)',
  () => {
    let connection: Connection;
    let service: StaffAnalyticsService;
    const dbName = `analytics_test_${Date.now()}_${process.pid}`;
    const query = Object.assign(new AnalyticsQueryDto(), {
      from: '2026-10-01',
      to: '2026-10-01',
    });
    const date = new Date('2026-10-01T08:00:00Z');
    const decimal = (value: string) => Types.Decimal128.fromString(value);
    beforeAll(async () => {
      if (!process.env.MONGODB_URI)
        throw new Error('BLOCKED_BY_DATABASE_CONFIGURATION');
      if (!/^analytics_test_\d+_\d+$/.test(dbName))
        throw new Error('UNSAFE_TEST_DATABASE');
      connection = await createConnection(process.env.MONGODB_URI, {
        dbName,
        serverSelectionTimeoutMS: 5000,
      }).asPromise();
      service = new StaffAnalyticsService(connection);
      await connection.db!.collection('payments').insertMany([
        {
          id: 'repay-1',
          idempotencyKey: 'same-event',
          loanId: 'loan-1',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: date,
          amount: decimal('100.25'),
          principalAmount: decimal('90'),
          interestAmount: decimal('10.25'),
          feeAmount: decimal('0'),
          penaltyAmount: decimal('0'),
        },
        {
          id: 'repay-retry',
          idempotencyKey: 'same-event',
          loanId: 'loan-1',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: date,
          amount: decimal('100.25'),
          principalAmount: decimal('90'),
          interestAmount: decimal('10.25'),
          feeAmount: decimal('0'),
          penaltyAmount: decimal('0'),
        },
        {
          id: 'failed',
          type: 'REPAYMENT',
          status: 'FAILED',
          completedAt: date,
          amount: decimal('900'),
        },
        {
          id: 'reversed',
          type: 'REPAYMENT',
          status: 'REVERSED',
          completedAt: date,
          amount: decimal('800'),
        },
        {
          id: 'refunded',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          repaymentRefunded: true,
          completedAt: date,
          amount: decimal('700'),
        },
        {
          id: 'payout',
          type: 'INVESTOR_RETURN',
          status: 'COMPLETED',
          completedAt: date,
          amount: decimal('50'),
          principalAmount: decimal('40'),
          interestAmount: decimal('10'),
        },
      ]);
      await connection.db!.collection('loans').insertMany([
        {
          id: 'loan-1',
          status: 'ACTIVE',
          repaymentStatus: 'DEFAULTED',
          overdueDays: 91,
          amount: decimal('1000'),
          outstandingPrincipal: decimal('90'),
          createdAt: date,
        },
        {
          id: 'review',
          status: 'SUBMITTED',
          applicationSignatureStatus: 'SIGNED',
          requiresHumanDecision: true,
          decisionOutcome: 'PENDING',
          submittedAt: date,
          createdAt: date,
        },
        {
          id: 'unsigned',
          status: 'SUBMITTED',
          applicationSignatureStatus: 'PENDING',
          requiresHumanDecision: true,
          createdAt: date,
        },
      ]);
      await connection.db!.collection('platform_fee_transactions').insertMany([
        {
          id: 'fee',
          loanId: 'loan-1',
          status: 'POSTED',
          postedAt: date,
          grossPrincipal: decimal('1000'),
          feeAmount: decimal('30'),
        },
        {
          id: 'fee-unposted',
          loanId: 'other',
          status: 'PENDING',
          postedAt: date,
          grossPrincipal: decimal('9999'),
          feeAmount: decimal('999'),
        },
      ]);
      await connection.db!.collection('financial_movements').insertOne({
        id: 'disb',
        currency: 'VND',
        type: 'BORROWER_DISBURSEMENT',
        status: 'COMPLETED',
        completedAt: date,
        amount: decimal('970'),
      });
    }, 15000);
    afterAll(async () => {
      await connection?.close();
    }); // Test fixture DB retained; no drop/reset/delete.
    it('deduplicates retries; excludes failed/reversed/refunded; separates payout and fee sources', async () => {
      const data = await service.overview(query);
      const metric = (id: string) => data.metrics.find((m) => m.id === id)!;
      expect(metric('repayment').value).toBe('100.25');
      expect(metric('investorInterest').value).toBe('10');
      expect(metric('platformFee').value).toBe('30');
      expect(metric('grossDisbursed').value).toBeNull();
      expect(metric('grossDisbursed').status).toBe('UNAVAILABLE');
      expect(metric('netDisbursed').value).toBe('970');
      expect(metric('outstandingPrincipal').status).toBe('UNAVAILABLE');
      expect(data.cashflow[0].repayment).toBe('100.25');
      expect(data.operations.find((row) => row.id === 'review')?.count).toBe(1);
    });
    it('queue separates repayment DEFAULTED and leaves absent workflow age unknown', async () => {
      const data = await service.queue(query);
      const row = data.items.find((item) => item.kind === 'DEFAULTED');
      expect(row?.targetId).toBe('loan-1');
      expect(row?.ageHours).toBeNull();
      expect(data.items.some((item) => item.targetId === 'unsigned')).toBe(
        false,
      );
    });
    it('exports all deduplicated filtered rows; projects no credentials/provider payloads', async () => {
      const data = await service.report('repayments', query);
      expect(data.total).toBe(1);
      expect(data.columns).toContain('idempotencyKey');
      expect(data.columns).toContain('fineractRepaymentTransactionId');
      expect(data.columns).not.toContain('providerSettlementEvidence');
      const exported = await service.exportCursor('repayments', query);
      expect((await exported.cursor.toArray()).length).toBe(data.total);
      await exported.cursor.close();
    });
    it('fills empty time buckets with zero', async () => {
      const data = await service.series(
        'financial_movements',
        { type: 'DOES_NOT_EXIST' },
        'completedAt',
        'amount',
        query,
      );
      expect(data).toEqual([{ date: '2026-10-01', value: '0' }]);
    });
    it('persists actual worker history without executing a worker during read', async () => {
      const monitor = new JobMonitorService(connection);
      const run = monitor.start('funding-lifecycle');
      monitor.finish(run, true);
      await Promise.all([
        ...(monitor as unknown as { pending: Set<Promise<unknown>> }).pending,
      ]);
      const result = await monitor.read();
      const job = result.jobs.find(
        (item) => item.name === 'funding-lifecycle',
      )!;
      expect(job.recentHistory[0].status).toBe('FAILED');
      expect(job.running).toBeNull();
      expect(job.recentHistory[0].safeErrorCode).toBe(
        'WORKER_EXECUTION_FAILED',
      );
    });
    it('empty real database reports verified zeros and no fabricated jobs or activity', async () => {
      const empty = new StaffAnalyticsService(
        connection.useDb(`${dbName}_empty`),
      );
      const result = await empty.overview(query, true);
      expect(
        result.metrics.find((metric) => metric.id === 'repayment')?.value,
      ).toBe('0');
      expect(result.activity).toEqual([]);
      expect((await empty.queue(query)).total).toBe(0);
    });
    it('secondary transfer contributes no new primary capital or funding amount', async () => {
      await connection.db!.collection('loans').insertOne({
        id: 'funding-partial',
        status: 'FUNDING',
        currency: 'VND',
        amount: decimal('20'),
        fundedAmount: decimal('5'),
        reservedFundingAmount: decimal('2'),
        fundingStartedAt: date,
        fundingExpiresAt: new Date(Date.now() + 86400000),
        createdAt: date,
        decisionOutcome: 'APPROVED',
      });
      await connection.db!.collection('investments').insertMany([
        {
          id: 'primary',
          loanId: 'funding-partial',
          status: 'ACTIVE',
          amount: decimal('5'),
          createdAt: date,
        },
        {
          id: 'secondary',
          loanId: 'funding-partial',
          status: 'ACTIVE',
          amount: decimal('50'),
          transferOriginId: 'primary',
          createdAt: date,
        },
      ]);
      const data = await service.overview(query);
      expect(
        data.metrics.find((metric) => metric.id === 'fundingFunded')?.value,
      ).toBe('5');
      expect(
        data.metrics.find((metric) => metric.id === 'fundingRemaining')?.value,
      ).toBe('15');
      const positions = await service.report('investments', query);
      expect(
        positions.items.find((row) => row.id === 'secondary')
          ?.primaryCapitalContribution,
      ).toBe('0');
      expect(
        positions.items.find((row) => row.id === 'primary')
          ?.primaryCapitalContribution,
      ).toBe('5');
    });
    it('refund completion, failed disbursement and pending payout are separated from successful money', async () => {
      await connection.db!.collection('refund_items').insertMany(
        ['PENDING', 'FAILED', 'COMPLETED'].map((status, index) => ({
          id: `refund-${index}`,
          loanId: 'loan-1',
          status,
          amount: decimal('50'),
          createdAt: date,
        })),
      );
      await connection.db!.collection('financial_movements').insertOne({
        id: 'failed-disb',
        type: 'BORROWER_DISBURSEMENT',
        currency: 'VND',
        status: 'FAILED',
        completedAt: date,
        lastAttemptAt: date,
        amount: decimal('99999'),
      });
      await connection.db!.collection('payments').insertOne({
        id: 'payout-pending',
        type: 'INVESTOR_RETURN',
        status: 'PENDING',
        dueAt: date,
        amount: decimal('99999'),
      });
      const data = await service.overview(query);
      expect(
        data.metrics.find((metric) => metric.id === 'netDisbursed')?.value,
      ).toBe('970');
      expect(
        data.metrics.find((metric) => metric.id === 'investorPayout')?.value,
      ).toBe('50');
      expect(data.operations.find((row) => row.id === 'refund')?.count).toBe(2);
      const work = await service.queue(query);
      expect(work.items.some((item) => item.targetId === 'refund-2')).toBe(
        false,
      );
    });
    it('FULL_PAYOFF is completed borrower repayment; cumulative overdue snapshots do not enter revenue', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-02',
        to: '2026-10-02',
      });
      const at = new Date('2026-10-02T08:00:00Z');
      await connection.db!.collection('payments').insertOne({
        id: 'payoff',
        type: 'REPAYMENT',
        repaymentMode: 'FULL_PAYOFF',
        status: 'COMPLETED',
        completedAt: at,
        amount: decimal('77.25'),
        principalAmount: decimal('70'),
        interestAmount: decimal('7.25'),
        feeAmount: decimal('0'),
        penaltyAmount: decimal('0'),
      });
      await connection.db!.collection('overdue_ledger').insertMany([
        {
          loanId: 'loan-1',
          asOfDate: '2026-10-01',
          totalPenaltyAccrued: decimal('1000'),
        },
        {
          loanId: 'loan-1',
          asOfDate: '2026-10-02',
          totalPenaltyAccrued: decimal('1500'),
        },
      ]);
      const data = await service.overview(next);
      expect(
        data.metrics.find((metric) => metric.id === 'repayment')?.value,
      ).toBe('77.25');
      expect(
        data.metrics.find((metric) => metric.id === 'platformFee')?.value,
      ).toBe('0');
      expect(
        (await service.report('repayments', next)).items[0].repaymentMode,
      ).toBe('FULL_PAYOFF');
    });
    it('missing confirmed amounts are unavailable in both cards and charts, not zero', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-03',
        to: '2026-10-03',
      });
      await connection.db!.collection('payments').insertOne({
        id: 'missing-amount',
        type: 'REPAYMENT',
        status: 'COMPLETED',
        completedAt: new Date('2026-10-03T08:00:00Z'),
      });
      const data = await service.overview(next);
      expect(
        data.metrics.find((metric) => metric.id === 'repayment')?.status,
      ).toBe('UNAVAILABLE');
      expect(data.sections.cashflow).toBe('UNAVAILABLE');
    });
    it('aggregates 1000 small decimals without float rounding loss', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-04',
        to: '2026-10-04',
      });
      await connection.db!.collection('payments').insertMany(
        Array.from({ length: 1000 }, (_, index) => ({
          id: `small-${index}`,
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-04T08:00:00Z'),
          amount: decimal('0.01'),
          principalAmount: decimal('0.01'),
          interestAmount: decimal('0'),
          feeAmount: decimal('0'),
          penaltyAmount: decimal('0'),
        })),
      );
      const data = await service.overview(next);
      expect(
        data.metrics.find((metric) => metric.id === 'repayment')?.value,
      ).toBe('10.00');
      expect(data.cashflow[0].repayment).toBe('10.00');
    });
    it('provider transaction ID deduplicates divergent retry keys consistently in cards, chart and export', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-05',
        to: '2026-10-05',
      });
      await connection.db!.collection('payments').insertMany(
        ['retry-a', 'retry-b'].map((id) => ({
          id,
          idempotencyKey: id,
          fineractRepaymentTransactionId: 'provider-same-event',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-05T08:00:00Z'),
          amount: decimal('20'),
          principalAmount: decimal('20'),
          interestAmount: decimal('0'),
          feeAmount: decimal('0'),
          penaltyAmount: decimal('0'),
        })),
      );
      const result = await service.overview(next);
      expect(
        result.metrics.find((metric) => metric.id === 'repayment')?.value,
      ).toBe('20');
      expect(result.cashflow[0].repayment).toBe('20');
      expect((await service.report('repayments', next)).total).toBe(1);
    });
    it('does not classify early-settlement fees and investor compensation as interest or platform revenue', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-06',
        to: '2026-10-06',
      });
      await connection.db!.collection('payments').insertMany([
        {
          id: 'early-borrower',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-06T08:00:00Z'),
          amount: decimal('105'),
          principalAmount: decimal('100'),
          interestAmount: decimal('0'),
          feeAmount: decimal('0'),
          penaltyAmount: decimal('0'),
          earlySettlementFeeAmount: decimal('5'),
          repaymentMode: 'FULL_PAYOFF',
        },
        {
          id: 'early-investor',
          type: 'INVESTOR_RETURN',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-06T08:00:00Z'),
          amount: decimal('105'),
          principalAmount: decimal('100'),
          interestAmount: decimal('0'),
          earlySettlementFeeAmount: decimal('5'),
        },
      ]);
      const data = await service.overview(next);
      const metric = (id: string) => data.metrics.find((row) => row.id === id)!;
      expect(metric('earlySettlementCollected').value).toBe('5');
      expect(metric('investorCompensation').value).toBe('5');
      expect(metric('interestCollected').value).toBe('0');
      expect(metric('investorInterest').value).toBe('0');
      expect(metric('platformFee').value).toBe('0');
      expect(
        (await service.report('payouts', next)).items[0]
          .earlySettlementFeeAmount,
      ).toBe('5');
    });
    it('conflicting successful repayment retry amounts fail closed in cards, charts, reports and export', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-07',
        to: '2026-10-07',
      });
      await connection.db!.collection('payments').insertMany(
        ['20', '21'].map((amount, index) => ({
          id: `conflict-${index}`,
          idempotencyKey: 'conflicting-event',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-07T08:00:00Z'),
          amount: decimal(amount),
          principalAmount: decimal(amount),
          interestAmount: decimal('0'),
        })),
      );
      const data = await service.overview(next);
      expect(data.metrics.find((row) => row.id === 'repayment')?.status).toBe(
        'UNAVAILABLE',
      );
      expect(data.sections.cashflow).toBe('UNAVAILABLE');
      await expect(service.report('repayments', next)).rejects.toThrow(
        'conflicting',
      );
      await expect(service.exportCursor('repayments', next)).rejects.toThrow(
        'conflicting',
      );
    });
    it('a reversal outside the requested period invalidates the original completed repayment', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-08',
        to: '2026-10-08',
      });
      await connection.db!.collection('payments').insertMany([
        {
          id: 'before-reversal',
          fineractRepaymentTransactionId: 'reverse-event',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-08T08:00:00Z'),
          amount: decimal('200'),
        },
        {
          id: 'after-reversal',
          fineractRepaymentTransactionId: 'reverse-event',
          type: 'REPAYMENT',
          status: 'REVERSED',
          completedAt: new Date('2026-10-09T08:00:00Z'),
          amount: decimal('200'),
        },
      ]);
      const data = await service.overview(next);
      expect(data.metrics.find((row) => row.id === 'repayment')?.value).toBe(
        '0',
      );
      expect(data.cashflow[0].repayment).toBe('0');
      expect((await service.report('repayments', next)).total).toBe(0);
    });
    it('deduplicates investor payout retries by provider transfer without collapsing separate investors', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-09',
        to: '2026-10-09',
      });
      await connection.db!.collection('payments').insertMany(
        ['payout-retry-a', 'payout-retry-b', 'payout-other-investor'].map(
          (id, index) => ({
            id,
            idempotencyKey: id,
            providerTransactionId: index === 2 ? 'transfer-b' : 'transfer-a',
            financialMovementId: id,
            loanId: 'payout-loan',
            investmentId: index === 2 ? 'investment-b' : 'investment-a',
            fineractRepaymentTransactionId: 'shared-borrower-repayment',
            type: 'INVESTOR_RETURN',
            status: 'COMPLETED',
            completedAt: new Date('2026-10-09T08:00:00Z'),
            amount: decimal('50'),
            principalAmount: decimal('40'),
            interestAmount: decimal('5'),
            earlySettlementFeeAmount: decimal('5'),
          }),
        ),
      );
      const data = await service.overview(next);
      expect(
        data.metrics.find((row) => row.id === 'investorPayout')?.value,
      ).toBe('100');
      expect(
        data.metrics.find((row) => row.id === 'investorCompensation')?.value,
      ).toBe('10');
      expect((await service.report('payouts', next)).total).toBe(2);
    });
    it('changed provider reference cannot hide a conflicting client/event-key payout retry', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-11',
        to: '2026-10-11',
      });
      await connection.db!.collection('payments').insertMany(
        ['10', '11'].map((amount, index) => ({
          id: `payout-alias-${index}`,
          idempotencyKey: 'same-payout-client-key',
          providerTransactionId: `changed-provider-${index}`,
          type: 'INVESTOR_RETURN',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-11T01:00:00Z'),
          amount: decimal(amount),
          principalAmount: decimal(amount),
          interestAmount: decimal('0'),
          earlySettlementFeeAmount: decimal('0'),
        })),
      );
      const data = await service.overview(next);
      expect(
        data.metrics.find((row) => row.id === 'investorPayout')?.status,
      ).toBe('UNAVAILABLE');
      await expect(service.exportCursor('payouts', next)).rejects.toThrow(
        'conflicting',
      );
    });
    it('keeps distinct partial repayments while suppressing failed attempts and refunded fee retries', async () => {
      const next = Object.assign(new AnalyticsQueryDto(), {
        from: '2026-10-10',
        to: '2026-10-10',
      });
      await connection.db!.collection('payments').insertMany([
        ...['partial-a', 'partial-b'].map((id) => ({
          id,
          fineractRepaymentTransactionId: id,
          type: 'REPAYMENT',
          status: 'COMPLETED',
          completedAt: new Date('2026-10-10T08:00:00Z'),
          amount: decimal('30'),
          principalAmount: decimal('25'),
          interestAmount: decimal('5'),
          feeAmount: decimal('0'),
          penaltyAmount: decimal('0'),
          earlySettlementFeeAmount: decimal('0'),
        })),
        {
          id: 'partial-failed',
          fineractRepaymentTransactionId: 'partial-a',
          type: 'REPAYMENT',
          status: 'FAILED',
          completedAt: new Date('2026-10-10T08:00:00Z'),
          amount: decimal('999'),
        },
      ]);
      await connection.db!.collection('platform_fee_transactions').insertMany([
        {
          id: 'fee-before-refund',
          loanId: 'refunded-fee-loan',
          status: 'POSTED',
          postedAt: new Date('2026-10-10T08:00:00Z'),
          grossPrincipal: decimal('100'),
          feeAmount: decimal('10'),
        },
        {
          id: 'fee-after-refund',
          loanId: 'refunded-fee-loan',
          status: 'REFUNDED',
          postedAt: new Date('2026-10-11T08:00:00Z'),
          feeAmount: decimal('10'),
        },
      ]);
      const data = await service.overview(next);
      expect(data.metrics.find((row) => row.id === 'repayment')?.value).toBe(
        '60',
      );
      expect(data.metrics.find((row) => row.id === 'platformFee')?.value).toBe(
        '0',
      );
      expect((await service.report('repayments', next)).total).toBe(2);
      expect((await service.report('revenue', next)).total).toBe(0);
    });
  },
);
