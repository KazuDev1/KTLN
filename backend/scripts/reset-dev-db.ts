import 'dotenv/config';
import { createConnection } from 'mongoose';

const APPLICATION_COLLECTIONS = [
  'users',
  'refresh_tokens',
  'borrower_profiles',
  'investor_profiles',
  'loans',
  'investments',
  'contracts',
  'payments',
  'notifications',
  'registration_jobs',
  'development_credentials',
  'ekyc_profiles',
  'ekyc_sessions',
  'ekyc_documents',
  'ekyc_webhook_events',
  'audit_logs',
] as const;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development database reset is disabled in production');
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
    const existing = new Set(
      (await database.listCollections({}, { nameOnly: true }).toArray()).map(
        (collection) => collection.name,
      ),
    );
    let deletedDocuments = 0;
    for (const name of APPLICATION_COLLECTIONS) {
      if (!existing.has(name)) continue;
      const result = await database.collection(name).deleteMany({});
      deletedDocuments += result.deletedCount;
      console.info(`Cleaned ${name}: ${result.deletedCount}`);
    }
    console.info(`Development reset complete. Deleted documents: ${deletedDocuments}`);
    console.info('Run npm run seed:dev-users to create the three development accounts.');
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Development database reset failed');
  process.exitCode = 1;
});
