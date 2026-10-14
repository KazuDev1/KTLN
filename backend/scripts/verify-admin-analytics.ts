import 'reflect-metadata';
import { createConnection } from 'mongoose';
import { loadBackendEnvironment } from './lib/load-backend-env';
import { StaffAnalyticsService } from '../src/modules/staff/analytics/staff-analytics.service';
import {
  AnalyticsQueryDto,
  REPORT_KINDS,
  resolvePeriod,
} from '../src/modules/staff/analytics/analytics-query.dto';
import { JobMonitorService } from '../src/modules/job-monitor/job-monitor.service';
import { createHash } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';

async function main() {
  loadBackendEnvironment();
  if (!process.env.MONGODB_URI)
    throw new Error('BLOCKED_BY_DATABASE_CONFIGURATION');
  const connection = await createConnection(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 5000,
  }).asPromise();
  try {
    await connection.db!.command({ ping: 1 });
    const collections = [
      'loans',
      'payments',
      'investments',
      'financial_movements',
      'platform_fee_transactions',
      'refund_items',
      'audit_logs',
      'job_execution_history',
    ];
    const counts = async () =>
      Object.fromEntries(
        await Promise.all(
          collections.map(
            async (name) =>
              [
                name,
                {
                  count: await connection.db!.collection(name).countDocuments(),
                  digest: await (async () => {
                    const hash = createHash('sha256');
                    const cursor = connection
                      .db!.collection(name)
                      .find({})
                      .sort({ _id: 1 });
                    for await (const row of cursor)
                      hash.update(JSON.stringify(row));
                    return hash.digest('hex');
                  })(),
                },
              ] as const,
          ),
        ),
      );
    const before = await counts();
    const service = new StaffAnalyticsService(connection);
    const query = new AnalyticsQueryDto();
    const overview = await service.overview(query, true);
    const period = resolvePeriod(query);
    const cents = (value: unknown) => {
      const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
      if (!match) throw new Error('INVALID_CONFIRMED_MONEY');
      return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
    };
    const independentChecks: {
      id: string;
      source: string;
      sourceTotalCents: string;
      matches: boolean;
    }[] = [];
    for (const source of [
      {
        collection: 'platform_fee_transactions',
        match: {
          status: 'POSTED',
          postedAt: { $gte: period.start, $lt: period.end },
        },
        fields: { platformFee: 'feeAmount' },
        key: 'loanId',
      },
      {
        collection: 'financial_movements',
        match: {
          currency: 'VND',
          type: 'BORROWER_DISBURSEMENT',
          status: 'COMPLETED',
          completedAt: { $gte: period.start, $lt: period.end },
        },
        fields: { netDisbursed: 'amount' },
        key: 'event',
      },
      {
        collection: 'payments',
        match: {
          type: 'REPAYMENT',
          status: 'COMPLETED',
          repaymentRefunded: { $ne: true },
          completedAt: { $gte: period.start, $lt: period.end },
        },
        fields: {
          repayment: 'amount',
          principalCollected: 'principalAmount',
          interestCollected: 'interestAmount',
          earlySettlementCollected: 'earlySettlementFeeAmount',
        },
        key: 'repayment',
      },
      {
        collection: 'payments',
        match: {
          type: 'INVESTOR_RETURN',
          status: 'COMPLETED',
          completedAt: { $gte: period.start, $lt: period.end },
        },
        fields: {
          investorPayout: 'amount',
          investorPrincipal: 'principalAmount',
          investorInterest: 'interestAmount',
          investorCompensation: 'earlySettlementFeeAmount',
        },
        key: 'payout',
      },
    ]) {
      const seen = new Set<string>();
      const totals = Object.fromEntries(
        Object.keys(source.fields).map((id) => [id, 0n]),
      );
      const cursor = connection
        .db!.collection(source.collection)
        .find(source.match)
        .sort({ _id: 1 });
      for await (const row of cursor) {
        const key = String(
          source.key === 'loanId'
            ? row.loanId
            : source.key === 'repayment'
              ? (row.fineractRepaymentTransactionId ??
                row.idempotencyKey ??
                row.id ??
                row._id)
              : source.key === 'payout'
                ? (row.providerTransactionId ??
                  row.financialMovementId ??
                  row.idempotencyKey ??
                  row.id ??
                  row._id)
                : (row.idempotencyKey ?? row.id ?? row._id),
        );
        if (seen.has(key)) continue;
        seen.add(key);
        for (const [id, field] of Object.entries(source.fields))
          totals[id] += cents(row[field]);
      }
      for (const [id, total] of Object.entries(totals)) {
        const metric = overview.metrics.find((item) => item.id === id);
        const matches =
          metric?.status === 'AVAILABLE' && cents(metric.value) === total;
        independentChecks.push({
          id,
          source: source.collection,
          sourceTotalCents: total.toString(),
          matches,
        });
        if (!matches) throw new Error('INDEPENDENT_SOURCE_MISMATCH');
      }
    }
    const queue = await service.queue(query);
    const reports = await Promise.all(
      REPORT_KINDS.map(async (kind) => {
        const result = await service.report(kind, query);
        const exported = await service.exportCursor(kind, query);
        const rows = await exported.cursor.toArray();
        await exported.cursor.close();
        return {
          kind,
          rows: result.total,
          exportRows: rows.length,
          consistent: rows.length === result.total,
        };
      }),
    );
    const jobs = await new JobMonitorService(connection).read();
    const policies = await service.policyHistory();
    const after = await counts();
    if (
      JSON.stringify(before) !== JSON.stringify(after) ||
      reports.some((report) => !report.consistent)
    )
      throw new Error('READ_VERIFICATION_MISMATCH');
    const result = JSON.stringify(
      {
        status: 'REAL_MONGO_READ_PASS',
        asOf: overview.asOf,
        period: overview.period,
        countsUnchanged: JSON.stringify(before) === JSON.stringify(after),
        counts: Object.fromEntries(
          Object.entries(after).map(([name, value]) => [name, value.count]),
        ),
        documentDigestsUnchanged:
          JSON.stringify(before) === JSON.stringify(after),
        metrics: overview.metrics.map((m) => ({
          id: m.id,
          status: m.status,
          value: m.value,
        })),
        queueTotal: queue.total,
        reports,
        independentChecks,
        jobs: jobs.jobs.map((j) => ({
          name: j.name,
          status: j.status,
          historyCount: j.recentHistory.length,
        })),
        policyVersionCount: policies.versions.length,
        warnings: overview.warnings,
      },
      null,
      2,
    );
    const output = process.argv
      .find((argument) => argument.startsWith('--output='))
      ?.slice(9);
    if (output) {
      const path = resolve(output);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, result + '\n', 'utf8');
      console.log(
        'REAL_MONGO_READ_PASS; verification artifact saved; no document changes',
      );
    } else console.log(result);
  } finally {
    await connection.close();
  }
}
void main().catch(() => {
  console.error(
    'ANALYTICS_VERIFICATION_FAILED; connection/provider details withheld',
  );
  process.exitCode = 1;
});
