import 'dotenv/config';
import { createConnection } from 'mongoose';

type MongoDocument = Record<string, unknown> & { _id: unknown };
type CollectionMigration = {
  source: string;
  target: string;
  filter: (document: MongoDocument) => Record<string, string>;
};

function requiredString(document: MongoDocument, field: string): string {
  const value = document[field];
  if (typeof value !== 'string' || !value) {
    throw new Error(`Cannot migrate document without ${field}`);
  }
  return value;
}

const MIGRATIONS: CollectionMigration[] = [
  {
    source: 'p2p_users',
    target: 'users',
    filter: (document) => ({ id: requiredString(document, 'id') }),
  },
  {
    source: 'p2p_refresh_tokens',
    target: 'refresh_tokens',
    filter: (document) => ({ id: requiredString(document, 'id') }),
  },
  {
    source: 'p2p_development_credentials',
    target: 'development_credentials',
    filter: (document) => ({ userId: requiredString(document, 'userId') }),
  },
];

function mongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  return uri;
}

async function ensureUsersIndexes(
  database: NonNullable<Awaited<ReturnType<typeof createConnection>>['db']>,
): Promise<void> {
  const users = database.collection('users');
  const indexes = await users.indexes();
  for (const field of ['email', 'phoneNumber']) {
    const indexName = `${field}_1`;
    if (indexes.some((index) => index.name === indexName)) {
      await users.dropIndex(indexName);
    }
    await users.createIndex(
      { [field]: 1 },
      {
        name: indexName,
        partialFilterExpression: { [field]: { $type: 'string' } },
        unique: true,
      },
    );
  }
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Collection migration is disabled in production');
  }

  const connection = await createConnection(mongoUri(), {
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

    for (const migration of MIGRATIONS) {
      if (!existing.has(migration.source)) continue;

      const source = database.collection(migration.source);
      const target = database.collection(migration.target);
      const documents = (await source.find({}).toArray()) as MongoDocument[];
      if (documents.length) {
        await target.bulkWrite(
          documents.map((document) => {
            const { _id, ...replacement } = document;
            return {
              replaceOne: {
                filter: migration.filter(document),
                replacement,
                upsert: true,
              },
            };
          }),
          { ordered: true },
        );
      }

      await source.drop();
      console.info(
        `Migrated ${documents.length} document(s): ${migration.source} -> ${migration.target}`,
      );
    }
    await ensureUsersIndexes(database);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Collection migration failed');
  process.exitCode = 1;
});
