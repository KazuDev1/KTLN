import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { randomUUID } from 'crypto';

const JOBS = [
  {
    name: 'funding-lifecycle',
    description: 'Funding warnings, expiration and refund batches',
  },
  {
    name: 'loan-servicing',
    description: 'Fineract servicing / overdue reconciliation',
  },
  {
    name: 'credit-scoring-recovery',
    description: 'Resume pending credit assessments',
  },
  { name: 'auto-invest', description: 'Automatic matching of funding loans' },
];
interface Run {
  id: string;
  name: string;
  startedAt: Date;
  instanceId: string;
}
interface JobHistoryRow {
  _id: string;
  recent: {
    id: string;
    status: string;
    startedAt: Date;
    finishedAt: Date;
    durationMs: number;
    safeErrorCode: string | null;
  }[];
  lastSuccess: Date | null;
  lastFailure: Date | null;
}
/** Observation writes are best-effort and never gate, retry or trigger business operations. */
@Injectable()
export class JobMonitorService {
  private readonly instanceId = randomUUID();
  private readonly running = new Map<string, Run>();
  private readonly pending = new Set<Promise<unknown>>();
  constructor(@InjectConnection() private readonly connection: Connection) {}
  private observe(operation: () => Promise<unknown>) {
    const promise = Promise.resolve()
      .then(operation)
      .catch(() => undefined);
    this.pending.add(promise);
    void promise.finally(() => this.pending.delete(promise));
  }
  start(name: string): Run {
    const run = {
      id: randomUUID(),
      name,
      startedAt: new Date(),
      instanceId: this.instanceId,
    };
    this.running.set(name, run);
    return run;
  }
  finish(run: Run, failed = false) {
    this.running.delete(run.name);
    const finishedAt = new Date();
    this.observe(() =>
      this.connection.db!.collection('job_execution_history').insertOne({
        ...run,
        finishedAt,
        durationMs: finishedAt.getTime() - run.startedAt.getTime(),
        status: failed ? 'FAILED' : 'SUCCESS',
        safeErrorCode: failed ? 'WORKER_EXECUTION_FAILED' : null,
      }),
    );
  }
  async read() {
    const rows = await this.connection
      .db!.collection('job_execution_history')
      .aggregate<JobHistoryRow>(
        [
          { $sort: { startedAt: -1 } },
          {
            $group: {
              _id: '$name',
              recent: {
                $firstN: {
                  n: 20,
                  input: {
                    id: '$id',
                    status: '$status',
                    startedAt: '$startedAt',
                    finishedAt: '$finishedAt',
                    durationMs: '$durationMs',
                    safeErrorCode: '$safeErrorCode',
                  },
                },
              },
              lastSuccess: {
                $max: {
                  $cond: [{ $eq: ['$status', 'SUCCESS'] }, '$finishedAt', null],
                },
              },
              lastFailure: {
                $max: {
                  $cond: [{ $eq: ['$status', 'FAILED'] }, '$finishedAt', null],
                },
              },
            },
          },
        ],
        { maxTimeMS: 10_000 },
      )
      .toArray();
    return {
      asOf: new Date().toISOString(),
      jobs: JOBS.map((job) => {
        const history = rows.find((row) => row._id === job.name);
        const active = this.running.get(job.name);
        return {
          ...job,
          enabled: null,
          running: active ? true : null,
          runningScope: 'THIS_PROCESS; null means not observed, not idle',
          lastStarted:
            active?.startedAt ?? history?.recent?.[0]?.startedAt ?? null,
          lastSuccess: history?.lastSuccess ?? null,
          lastFailure: history?.lastFailure ?? null,
          recentHistory: history?.recent ?? [],
          status: active ? 'RUNNING' : history ? 'OBSERVED' : 'NOT_OBSERVED',
        };
      }),
      warnings: [
        'History begins when instrumentation is deployed. SUCCESS means worker cycle completed; inspect operational queue for per-item failures. No historical runs are fabricated.',
      ],
    };
  }
}
