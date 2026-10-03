import 'dotenv/config';
import { createConnection } from 'mongoose';

function mongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  return uri;
}

async function main(): Promise<void> {
  const connection = await createConnection(mongoUri(), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const database = connection.db;
    if (!database)
      throw new Error('MongoDB database connection is unavailable');

    const executions = database.collection('auto_invest_executions');
    const configs = database.collection('auto_invest_configs');
    const loans = database.collection('loans');
    const indexes = await executions.indexes();
    const uniquePairIndex = indexes.find(
      (index) =>
        index.unique === true &&
        index.key.configId === 1 &&
        index.key.loanId === 1 &&
        Object.keys(index.key).length === 2,
    );

    if (uniquePairIndex?.name) {
      await executions.dropIndex(uniquePairIndex.name);
    }

    await executions.createIndex(
      { configId: 1, loanId: 1, createdAt: -1 },
      { name: 'configId_1_loanId_1_createdAt_-1' },
    );
    await executions.createIndex(
      { batchId: 1, loanId: 1 },
      { name: 'batchId_1_loanId_1' },
    );
    await configs.createIndex(
      { status: 1, lastMatchedAt: 1, createdAt: 1 },
      { name: 'status_1_lastMatchedAt_1_createdAt_1' },
    );
    await loans.createIndex(
      { status: 1, autoInvestLastScannedAt: 1, id: 1 },
      { name: 'status_1_autoInvestLastScannedAt_1_id_1' },
    );

    console.info(
      'Auto Invest supports repeat investments, LRM ordering, and fair loan scanning',
    );
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Auto Invest migration failed',
  );
  process.exitCode = 1;
});
