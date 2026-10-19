import 'dotenv/config';
import { createConnection } from 'mongoose';

const INDEX_NAME = 'borrowerId_1_draftCreationFingerprint_1';
const ACTIVE_STATUSES = [
  'DRAFT',
  'PENDING_SIGNATURE',
  'SUBMITTED',
  'CREDIT_ASSESSMENT',
  'APPROVED',
  'FUNDING',
  'FUNDED',
  'ACTIVE',
  'OVERDUE',
];

function mongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  return uri;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Loan index migration is disabled in production');
  }

  const connection = await createConnection(mongoUri(), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const database = connection.db;
    if (!database) throw new Error('MongoDB database connection is unavailable');

    const loans = database.collection('loans');
    const activeDuplicates = await loans
      .aggregate([
        {
          $match: {
            draftCreationFingerprint: { $type: 'string' },
            status: { $in: ACTIVE_STATUSES },
          },
        },
        {
          $group: {
            _id: { borrowerId: '$borrowerId', fingerprint: '$draftCreationFingerprint' },
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ])
      .toArray();
    if (activeDuplicates.length > 0) {
      throw new Error(
        `Cannot migrate loan fingerprint index: ${activeDuplicates.length} active duplicate group(s) exist`,
      );
    }

    const indexes = await loans.indexes();
    const current = indexes.find((index) => index.name === INDEX_NAME);
    if (current) {
      await loans.dropIndex(INDEX_NAME);
      console.info(`Dropped legacy index ${INDEX_NAME}`);
    }

    await loans.createIndex(
      { borrowerId: 1, draftCreationFingerprint: 1 },
      {
        name: INDEX_NAME,
        unique: true,
        partialFilterExpression: {
          draftCreationFingerprint: { $type: 'string' },
          status: { $in: ACTIVE_STATUSES },
        },
      },
    );
    console.info(
      `Created ${INDEX_NAME}: unique only for ${ACTIVE_STATUSES.join(', ')}`,
    );
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Loan index migration failed',
  );
  process.exitCode = 1;
});
