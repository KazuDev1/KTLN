import 'dotenv/config';
import { createConnection } from 'mongoose';

const INDEXES = [
  {
    key: { investmentId: 1 },
    name: 'investmentId_1',
    options: { unique: true },
  },
  {
    key: { loanId: 1, acceptedAt: 1 },
    name: 'loanId_1_acceptedAt_1',
    options: {},
  },
  {
    key: { investorId: 1, loanId: 1, acceptedAt: 1 },
    name: 'investorId_1_loanId_1_acceptedAt_1',
    options: {},
  },
] as const;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Investor-acceptance index migration is disabled in production; run it from the controlled deployment job.',
    );
  }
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
    const collection = database.collection('investor_acceptances');
    const existing = await collection.indexes();
    for (const index of INDEXES) {
      if (existing.some((candidate) => candidate.name === index.name)) {
        console.info(`${index.name} already exists`);
        continue;
      }
      await collection.createIndex(index.key, {
        ...index.options,
        name: index.name,
      });
      console.info(`Created ${index.name}`);
    }
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Investor-acceptance index migration failed',
  );
  process.exitCode = 1;
});
