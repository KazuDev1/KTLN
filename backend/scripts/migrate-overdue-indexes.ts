import 'dotenv/config';
import { createConnection } from 'mongoose';

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const database = connection.db;
    if (!database)
      throw new Error('MongoDB database connection is unavailable');
    await database.collection('borrower_profiles').createIndex(
      { debtGroupVerificationPending: 1, userId: 1 },
      { partialFilterExpression: { debtGroupVerificationPending: true } },
    );
    const history = database.collection('credit_score_history');
    await history.createIndex({ id: 1 }, { unique: true });
    await history.createIndex(
      { loanId: 1, tierId: 1 },
      { name: 'credit_score_history_loan_tier_unique', unique: true },
    );
    const ledger = database.collection('overdue_ledger');
    await ledger.createIndex({ id: 1 }, { unique: true });
    await ledger.createIndex(
      { loanId: 1, installmentNumber: 1, asOfDate: 1 },
      { unique: true },
    );

    const policyVersions = database.collection('overdue_policy_versions');
    await policyVersions.createIndex({ version: 1 }, { unique: true });

    const notifications = database.collection('notifications');
    await notifications.createIndex(
      { deduplicationKey: 1 },
      {
        unique: true,
        partialFilterExpression: { deduplicationKey: { $type: 'string' } },
      },
    );
    console.info('Overdue and credit score indexes are ready');
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
