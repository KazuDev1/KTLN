import 'dotenv/config';
import { createConnection } from 'mongoose';

const COLLECTION_NAME = 'system_settings';
const LEGACY_INDEX_NAME = 'id_1';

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
    if (!database) throw new Error('MongoDB database connection is unavailable');

    const collection = database.collection(COLLECTION_NAME);
    const indexes = await collection.indexes();
    const legacyIndex = indexes.find(
      (index) =>
        index.name === LEGACY_INDEX_NAME &&
        index.key != null &&
        Object.keys(index.key).length === 1 &&
        index.key.id === 1,
    );

    if (!legacyIndex) {
      console.info(`No legacy ${LEGACY_INDEX_NAME} index found on ${COLLECTION_NAME}`);
      return;
    }

    await collection.dropIndex(LEGACY_INDEX_NAME);
    console.info(`Dropped legacy ${LEGACY_INDEX_NAME} index from ${COLLECTION_NAME}`);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'System settings index migration failed',
  );
  process.exitCode = 1;
});
