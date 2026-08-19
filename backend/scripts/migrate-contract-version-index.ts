import 'dotenv/config';
import { createConnection } from 'mongoose';

const LEGACY_INDEX = 'loanId_1';
const VERSION_INDEX = 'loanId_1_scope_1_version_1';

function mongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  return uri;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Contract index migration is disabled in production');
  }

  const connection = await createConnection(mongoUri(), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const database = connection.db;
    if (!database) throw new Error('MongoDB database connection is unavailable');
    const contracts = database.collection('contracts');
    const indexes = await contracts.indexes();

    if (indexes.some((index) => index.name === LEGACY_INDEX)) {
      await contracts.dropIndex(LEGACY_INDEX);
      console.info(`Dropped legacy unique index ${LEGACY_INDEX}`);
    }

    if (!indexes.some((index) => index.name === VERSION_INDEX)) {
      await contracts.createIndex(
        { loanId: 1, scope: 1, version: 1 },
        {
          name: VERSION_INDEX,
          unique: true,
          partialFilterExpression: {
            loanId: { $type: 'string' },
            scope: { $type: 'string' },
            version: { $type: 'number' },
          },
        },
      );
      console.info(`Created ${VERSION_INDEX}`);
    }
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Contract index migration failed',
  );
  process.exitCode = 1;
});
