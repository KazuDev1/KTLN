import { createConnection } from 'mongoose';
import { loadBackendEnvironment } from './lib/load-backend-env';

/** Additive non-unique indexes only. No drops, data updates, TTL deletion or worker startup. */
async function main() {
  loadBackendEnvironment();
  if (!process.env.MONGODB_URI)
    throw new Error('DATABASE_CONFIGURATION_MISSING');
  const connection = await createConnection(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 5000,
  }).asPromise();
  const apply = process.argv.includes('--apply');
  const specs: [string, string, Record<string, 1 | -1>][] = [
    [
      'payments',
      'analytics_payment_completed',
      { type: 1, status: 1, completedAt: 1 },
    ],
    [
      'financial_movements',
      'analytics_disbursement_completed',
      { currency: 1, type: 1, status: 1, completedAt: 1 },
    ],
    [
      'platform_fee_transactions',
      'analytics_fee_posted',
      { status: 1, postedAt: 1 },
    ],
    ['loans', 'analytics_funding_deadline', { status: 1, fundingExpiresAt: 1 }],
    ['loans', 'analytics_overdue_risk', { status: 1, overdueDays: 1 }],
    [
      'loans',
      'analytics_servicing_snapshot',
      {
        status: 1,
        servicingScheduleAvailable: 1,
        servicingScheduleSyncedAt: 1,
        nextInstallmentDueAt: 1,
      },
    ],
  ];
  try {
    for (const [collection, name, keys] of specs) {
      const target = connection.db!.collection(collection);
      const exists = await connection
        .db!.listCollections({ name: collection }, { nameOnly: true })
        .hasNext();
      const indexes = exists ? await target.indexes() : [];
      const same = indexes.some(
        (index) => JSON.stringify(index.key) === JSON.stringify(keys),
      );
      if (!same && apply) await target.createIndex(keys, { name });
      console.log(
        `${collection}: ${same ? 'EXISTING_UNCHANGED' : apply ? 'ADDED' : 'DRY_RUN_ADD'} ${name}`,
      );
    }
  } finally {
    await connection.close();
  }
}
void main().catch(() => {
  console.error('INDEX_MIGRATION_FAILED; connection details withheld');
  process.exitCode = 1;
});
