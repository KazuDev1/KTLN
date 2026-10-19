import { loadBackendEnvironment } from './lib/load-backend-env';
import { createConnection, type Connection } from 'mongoose';
import { createHash } from 'node:crypto';

async function snapshot(database: NonNullable<Connection['db']>) {
  const result: Record<string, { count: number; digest: string }> = {};
  for (const name of ['contracts', 'loans', 'smart_ca_signing_transactions']) {
    const hash = createHash('sha256');
    let count = 0;
    for await (const document of database
      .collection(name)
      .find({})
      .sort({ _id: 1 })) {
      hash.update(JSON.stringify(document));
      count++;
    }
    result[name] = { count, digest: hash.digest('hex') };
  }
  return result;
}

async function main() {
  loadBackendEnvironment();
  if (process.env.NODE_ENV === 'production')
    throw new Error('Production migration is disabled');
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  const connection = await createConnection(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10000,
    directConnection: true,
  }).asPromise();
  try {
    const db = connection.db;
    if (!db) throw new Error('Database unavailable');
    const collections = await db
      .listCollections({ name: 'smart_ca_signing_transactions' })
      .toArray();
    if (!collections.length) {
      console.info('No SmartCA collection; no migration required.');
      return;
    }
    const collection = db.collection('smart_ca_signing_transactions');
    const before = await snapshot(db);
    const indexes = await collection.indexes();
    let ttlIndexesFound = 0;
    for (const index of indexes) {
      if (
        index.key.expiresAt === 1 &&
        Object.keys(index.key).length === 1 &&
        index.expireAfterSeconds !== undefined &&
        index.name
      ) {
        ttlIndexesFound++;
        if (process.argv.includes('--apply')) {
          await collection.dropIndex(index.name);
          console.info(
            'Removed signature-evidence TTL index; no documents deleted.',
          );
        } else
          console.info(
            'TTL index found. Use --apply to retain signing evidence.',
          );
      }
    }
    const after = await snapshot(db);
    const historyUnchanged = JSON.stringify(before) === JSON.stringify(after);
    console.info(
      JSON.stringify({
        check: 'RETENTION_MIGRATION',
        apply: process.argv.includes('--apply'),
        ttlIndexesFound,
        historyUnchanged,
        counts: Object.fromEntries(
          Object.entries(after).map(([name, value]) => [name, value.count]),
        ),
      }),
    );
    if (!historyUnchanged)
      throw new Error('Historical data changed during migration verification');
  } finally {
    await connection.close();
  }
}
void main().catch(() => {
  console.error('Retention migration failed; no database details logged.');
  process.exitCode = 1;
});
