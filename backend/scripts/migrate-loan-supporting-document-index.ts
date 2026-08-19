import 'dotenv/config';
import { createConnection } from 'mongoose';

const INDEX_NAME = 'loan_borrower_sha256_uploaded_unique';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Loan supporting-document index migration is disabled in production');
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const database = connection.db;
    if (!database) throw new Error('MongoDB database connection is unavailable');
    const collection = database.collection('loan_supporting_documents');
    const indexes = await collection.indexes();
    if (!indexes.some((index) => index.name === INDEX_NAME)) {
      await collection.createIndex(
        { loanId: 1, borrowerId: 1, sha256: 1 },
        {
          name: INDEX_NAME,
          unique: true,
          partialFilterExpression: { status: 'UPLOADED' },
        },
      );
      console.info(`Created ${INDEX_NAME}`);
    } else {
      console.info(`${INDEX_NAME} already exists`);
    }
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Loan supporting-document index migration failed',
  );
  process.exitCode = 1;
});
