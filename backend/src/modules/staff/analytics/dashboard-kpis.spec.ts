import { Connection, createConnection, Types } from 'mongoose';
import { AnalyticsQueryDto } from './analytics-query.dto';
import { StaffAnalyticsService } from './staff-analytics.service';

type PipelineStage = {
  $match?: Record<string, unknown> & { $or?: unknown[] };
  $group?: { _id?: unknown };
  $lookup?: {
    from?: string;
    localField?: string;
    foreignField?: string;
    pipeline?: PipelineStage[];
  };
};

type AggregateTarget = {
  aggregate(name: string, pipeline: PipelineStage[]): Promise<unknown[]>;
};

type DashboardKpiQueries = {
  countCustomerAccounts(): Promise<number>;
  countSignedLoanContracts(): Promise<number>;
  principalSnapshot(): Promise<Record<string, unknown>>;
};

const aggregateSpy = (service: StaffAnalyticsService) =>
  jest.spyOn(service as unknown as AggregateTarget, 'aggregate');

const kpiQueries = (service: StaffAnalyticsService) =>
  service as unknown as DashboardKpiQueries;

describe('Dashboard lending KPI queries', () => {
  it('counts customer documents once through either customer-role field', async () => {
    const countDocuments = jest.fn().mockResolvedValue(2);
    const connection = {
      db: { collection: () => ({ countDocuments }) },
    } as unknown as Connection;
    const service = new StaffAnalyticsService(connection);

    await expect(kpiQueries(service).countCustomerAccounts()).resolves.toBe(2);
    expect(countDocuments).toHaveBeenCalledWith(
      {
        deletedAt: null,
        $or: [
          { primaryRole: { $in: ['BORROWER', 'INVESTOR'] } },
          { roles: { $in: ['BORROWER', 'INVESTOR'] } },
        ],
      },
      { maxTimeMS: 15_000 },
    );
  });

  it('counts only active signed funded loan contracts, once per loan', async () => {
    const connection = {
      db: { collection: () => ({}) },
    } as unknown as Connection;
    const service = new StaffAnalyticsService(connection);
    const aggregate = aggregateSpy(service).mockResolvedValue([{ count: 2 }]);

    await expect(kpiQueries(service).countSignedLoanContracts()).resolves.toBe(
      2,
    );
    const [name, pipeline] = aggregate.mock.calls[0];
    const contractMatch = pipeline[0]?.$match;
    expect(name).toBe('contracts');
    expect(contractMatch).toMatchObject({
      type: 'LOAN',
      status: 'ACTIVE',
      loanId: { $type: 'string', $ne: '' },
    });
    expect(pipeline[1]).toEqual({ $group: { _id: '$loanId' } });
    expect(contractMatch?.$or).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          scope: 'FUNDED',
          finalizedAt: { $type: 'date' },
          'borrowerAcceptance.signedAt': { $type: 'date' },
        }),
        expect.objectContaining({
          signedAt: { $type: 'date' },
          signedByUserId: { $type: 'string' },
        }),
      ]),
    );
  });

  it('uses completed loan principal and deduplicated repayment principal without a date range', async () => {
    const connection = {
      db: { collection: () => ({}) },
    } as unknown as Connection;
    const service = new StaffAnalyticsService(connection);
    const aggregate = aggregateSpy(service).mockResolvedValue([
      {
        disbursed: Types.Decimal128.fromString('650'),
        disbursedMissing: 0,
        collectedPrincipal: Types.Decimal128.fromString('330'),
        repaymentMissing: 0,
        overpaidLoans: 0,
        outstandingPrincipal: Types.Decimal128.fromString('320'),
      },
    ]);

    const snapshot = await kpiQueries(service).principalSnapshot();
    expect(String(snapshot.outstandingPrincipal)).toBe('320');
    const [name, pipeline] = aggregate.mock.calls[0];
    expect(name).toBe('loans');
    expect(pipeline[0].$match).toEqual({
      currency: { $in: ['VND', null] },
      disbursementStatus: 'COMPLETED',
    });
    const lookup = pipeline.find((stage) => stage.$lookup)?.$lookup;
    expect(lookup).toBeDefined();
    if (!lookup) throw new Error('Missing repayment aggregation lookup');
    expect(lookup).toMatchObject({
      from: 'payments',
      localField: 'id',
      foreignField: 'loanId',
    });
    expect(
      lookup.pipeline?.some(
        (stage) =>
          stage.$match?.status === 'COMPLETED' &&
          (stage.$match?.repaymentRefunded as { $ne?: unknown } | undefined)
            ?.$ne === true,
      ),
    ).toBe(true);
    expect(lookup.pipeline?.some((stage) => stage.$group?._id != null)).toBe(
      true,
    );
    expect(JSON.stringify(pipeline)).not.toContain('"$gte"');
  });

  it('returns empty-system zeros and marks source failures unavailable', async () => {
    const emptyConnection = {
      db: { collection: () => ({ countDocuments: () => Promise.resolve(0) }) },
    } as unknown as Connection;
    const emptyService = new StaffAnalyticsService(emptyConnection);
    aggregateSpy(emptyService).mockResolvedValue([]);
    const empty = await emptyService.overview(new AnalyticsQueryDto());
    const value = (id: string) => empty.metrics.find((item) => item.id === id)!;
    for (const id of [
      'customerCount',
      'signedLoanContractCount',
      'totalDisbursed',
      'outstandingPrincipal',
    ]) {
      expect(value(id).value).toBe('0');
      expect(value(id).status).toBe('AVAILABLE');
    }

    const failedConnection = {
      db: {
        collection: () => ({
          countDocuments: () => Promise.reject(new Error('SOURCE_UNAVAILABLE')),
        }),
      },
    } as unknown as Connection;
    const failedService = new StaffAnalyticsService(failedConnection);
    aggregateSpy(failedService).mockRejectedValue(
      new Error('SOURCE_UNAVAILABLE'),
    );
    const failed = await failedService.overview(new AnalyticsQueryDto());
    for (const id of [
      'customerCount',
      'signedLoanContractCount',
      'totalDisbursed',
      'outstandingPrincipal',
    ]) {
      const item = failed.metrics.find((metric) => metric.id === id)!;
      expect(item.value).toBeNull();
      expect(item.status).toBe('UNAVAILABLE');
    }
    expect(
      failed.metrics.find((metric) => metric.id === 'totalDisbursed')
        ?.timeBasis,
    ).toBe('ALL_HISTORY');
  });
});

const realDatabase =
  process.env.ANALYTICS_MONGO_TEST === '1' ? describe : describe.skip;
realDatabase(
  'Dashboard KPI aggregation against isolated Mongo test databases',
  () => {
    let connection: Connection;
    let service: StaffAnalyticsService;
    const dbName = `analytics_kpi_test_${Date.now()}_${process.pid}`;
    const date = new Date('2020-06-01T08:00:00Z');
    const decimal = (amount: string) => Types.Decimal128.fromString(amount);
    const query = Object.assign(new AnalyticsQueryDto(), {
      from: '2026-10-01',
      to: '2026-10-01',
    });

    beforeAll(async () => {
      if (!process.env.MONGODB_URI)
        throw new Error('BLOCKED_BY_DATABASE_CONFIGURATION');
      if (!/^analytics_kpi_test_\d+_\d+$/.test(dbName))
        throw new Error('UNSAFE_TEST_DATABASE');
      connection = await createConnection(process.env.MONGODB_URI, {
        dbName,
        serverSelectionTimeoutMS: 5000,
      }).asPromise();
      service = new StaffAnalyticsService(connection);

      await connection.db!.collection('users').insertMany([
        {
          id: 'customer-both-roles',
          primaryRole: 'BORROWER',
          roles: ['BORROWER', 'INVESTOR'],
          deletedAt: null,
        },
        {
          id: 'customer-investor',
          primaryRole: 'INVESTOR',
          roles: ['INVESTOR'],
          deletedAt: null,
        },
        { id: 'staff-admin', primaryRole: 'ADMIN', roles: ['ADMIN'] },
        {
          id: 'deleted-customer',
          primaryRole: 'BORROWER',
          roles: ['BORROWER'],
          deletedAt: date,
        },
      ]);

      await connection.db!.collection('contracts').insertMany([
        {
          id: 'funded-contract-v1',
          loanId: 'contract-loan-1',
          type: 'LOAN',
          scope: 'FUNDED',
          status: 'ACTIVE',
          version: 1,
          finalizedAt: date,
          borrowerAcceptance: { signedAt: date },
        },
        {
          id: 'funded-contract-v2',
          loanId: 'contract-loan-1',
          type: 'LOAN',
          scope: 'FUNDED',
          status: 'ACTIVE',
          version: 2,
          finalizedAt: date,
          borrowerAcceptance: { signedAt: date },
        },
        {
          id: 'legacy-signed-contract',
          loanId: 'contract-loan-2',
          type: 'LOAN',
          status: 'ACTIVE',
          version: 1,
          documentHash: 'signed-hash',
          signedContractHash: 'signed-hash',
          signedContractVersion: 1,
          signedAt: date,
          signedByUserId: 'customer-both-roles',
        },
        {
          id: 'application-contract',
          loanId: 'contract-loan-3',
          type: 'LOAN',
          scope: 'APPLICATION',
          status: 'ACTIVE',
          version: 1,
          finalizedAt: date,
          borrowerAcceptance: { signedAt: date },
        },
        {
          id: 'unsigned-contract',
          loanId: 'contract-loan-4',
          type: 'LOAN',
          scope: 'FUNDED',
          status: 'PENDING',
          version: 1,
        },
        {
          id: 'cancelled-contract',
          loanId: 'contract-loan-5',
          type: 'LOAN',
          scope: 'FUNDED',
          status: 'CANCELLED',
          version: 1,
          finalizedAt: date,
          borrowerAcceptance: { signedAt: date },
        },
      ]);

      await connection.db!.collection('loans').insertMany([
        {
          id: 'loan-partial-overdue',
          amount: decimal('100'),
          grossPrincipal: decimal('100'),
          currency: 'VND',
          disbursementStatus: 'COMPLETED',
          status: 'OVERDUE',
          disbursedAt: date,
        },
        {
          id: 'loan-paid-off',
          amount: decimal('200'),
          grossPrincipal: decimal('200'),
          currency: 'VND',
          disbursementStatus: 'COMPLETED',
          status: 'COMPLETED',
          disbursedAt: date,
        },
        {
          id: 'loan-partial',
          amount: decimal('300'),
          grossPrincipal: null,
          currency: 'VND',
          disbursementStatus: 'COMPLETED',
          status: 'ACTIVE',
          disbursedAt: date,
        },
        {
          id: 'loan-reversed-payment',
          amount: decimal('50'),
          grossPrincipal: decimal('50'),
          currency: 'VND',
          disbursementStatus: 'COMPLETED',
          status: 'ACTIVE',
          disbursedAt: date,
        },
        {
          id: 'loan-failed-disbursement',
          amount: decimal('500'),
          currency: 'VND',
          disbursementStatus: 'FAILED',
          status: 'FUNDED',
        },
        {
          id: 'loan-processing-disbursement',
          amount: decimal('700'),
          currency: 'VND',
          disbursementStatus: 'PROCESSING',
          status: 'FUNDED',
        },
      ]);

      await connection.db!.collection('payments').insertMany([
        {
          id: 'partial-payment',
          idempotencyKey: 'partial-payment-event',
          fineractRepaymentTransactionId: 'fineract-partial-1',
          loanId: 'loan-partial-overdue',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          amount: decimal('35'),
          principalAmount: decimal('30'),
          completedAt: date,
        },
        {
          id: 'partial-payment-retry',
          idempotencyKey: 'partial-payment-event',
          fineractRepaymentTransactionId: 'fineract-partial-1',
          loanId: 'loan-partial-overdue',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          amount: decimal('35'),
          principalAmount: decimal('30'),
          completedAt: date,
        },
        {
          id: 'payoff-payment',
          idempotencyKey: 'payoff-event',
          fineractRepaymentTransactionId: 'fineract-payoff-1',
          loanId: 'loan-paid-off',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          amount: decimal('210'),
          principalAmount: decimal('200'),
          interestAmount: decimal('10'),
          completedAt: date,
        },
        {
          id: 'overdue-partial-payment',
          idempotencyKey: 'overdue-partial-event',
          fineractRepaymentTransactionId: 'fineract-partial-2',
          loanId: 'loan-partial',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          amount: decimal('110'),
          principalAmount: decimal('100'),
          interestAmount: decimal('10'),
          completedAt: date,
        },
        {
          id: 'reversed-payment-success',
          idempotencyKey: 'reversed-event',
          fineractRepaymentTransactionId: 'fineract-reversed-1',
          loanId: 'loan-reversed-payment',
          type: 'REPAYMENT',
          status: 'COMPLETED',
          amount: decimal('20'),
          principalAmount: decimal('20'),
          completedAt: date,
        },
        {
          id: 'reversed-payment-record',
          idempotencyKey: 'reversed-event',
          fineractRepaymentTransactionId: 'fineract-reversed-1',
          loanId: 'loan-reversed-payment',
          type: 'REPAYMENT',
          status: 'REVERSED',
          amount: decimal('20'),
          principalAmount: decimal('20'),
          repaymentRefunded: true,
          completedAt: date,
        },
        {
          id: 'failed-repayment',
          idempotencyKey: 'failed-repayment-event',
          loanId: 'loan-partial-overdue',
          type: 'REPAYMENT',
          status: 'FAILED',
          amount: decimal('999'),
          principalAmount: decimal('999'),
          completedAt: date,
        },
      ]);

      await connection.db!.collection('financial_movements').insertMany([
        {
          id: 'duplicate-disbursement-1',
          idempotencyKey: 'same-disbursement',
          loanId: 'loan-partial-overdue',
          currency: 'VND',
          type: 'BORROWER_DISBURSEMENT',
          status: 'COMPLETED',
          amount: decimal('100'),
          completedAt: date,
        },
        {
          id: 'duplicate-disbursement-2',
          idempotencyKey: 'same-disbursement',
          loanId: 'loan-partial-overdue',
          currency: 'VND',
          type: 'BORROWER_DISBURSEMENT',
          status: 'COMPLETED',
          amount: decimal('100'),
          completedAt: date,
        },
        {
          id: 'failed-disbursement-movement',
          loanId: 'loan-failed-disbursement',
          currency: 'VND',
          type: 'BORROWER_DISBURSEMENT',
          status: 'FAILED',
          amount: decimal('500'),
          completedAt: date,
        },
      ]);
    }, 15_000);

    afterAll(async () => {
      await connection?.close();
    }); // Isolated KPI test database is retained; no drop/reset/delete.

    it('counts unique customer accounts and active signed loan agreements', async () => {
      const data = await service.overview(query);
      const metric = (id: string) =>
        data.metrics.find((item) => item.id === id)!;
      expect(metric('customerCount').value).toBe('2');
      expect(metric('signedLoanContractCount').value).toBe('2');
    });

    it('includes all-history disbursements and current principal, excluding failed, retried and reversed events', async () => {
      const data = await service.overview(query);
      const metric = (id: string) =>
        data.metrics.find((item) => item.id === id)!;
      expect(metric('totalDisbursed').value).toBe('650');
      expect(metric('totalDisbursed').timeBasis).toBe('ALL_HISTORY');
      expect(metric('outstandingPrincipal').value).toBe('320');
      expect(metric('outstandingPrincipal').timeBasis).toBe('CURRENT_SNAPSHOT');
    });

    it('reports zeros for an empty isolated database', async () => {
      const empty = new StaffAnalyticsService(
        connection.useDb(`${dbName}_empty`),
      );
      const data = await empty.overview(query);
      for (const id of [
        'customerCount',
        'signedLoanContractCount',
        'totalDisbursed',
        'outstandingPrincipal',
      ]) {
        const metric = data.metrics.find((item) => item.id === id)!;
        expect(metric.value).toBe('0');
        expect(metric.status).toBe('AVAILABLE');
      }
    });
  },
);
