import 'dotenv/config';
import { createConnection } from 'mongoose';

const COLLECTION_NAME = 'platform_fee_transactions';

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const database = connection.db;
    if (!database) throw new Error('MongoDB database connection is unavailable');
    const exists = await database.listCollections({ name: COLLECTION_NAME }).hasNext();
    if (!exists) await database.createCollection(COLLECTION_NAME);
    const collection = database.collection(COLLECTION_NAME);
    await collection.createIndexes([
      { key: { id: 1 }, name: 'id_1', unique: true },
      { key: { loanId: 1 }, name: 'loanId_1', unique: true },
      { key: { idempotencyKey: 1 }, name: 'idempotencyKey_1', unique: true },
      { key: { borrowerId: 1, status: 1, createdAt: -1 }, name: 'borrowerId_1_status_1_createdAt_-1' },
    ]);
    console.info(`Platform fee ledger collection and indexes are ready: ${COLLECTION_NAME}`);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Platform fee ledger migration failed');
  process.exitCode = 1;
});
