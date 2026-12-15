import 'dotenv/config';
import 'reflect-metadata';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createConnection, Schema, type Connection } from 'mongoose';

// Loading schemas directly avoids starting workers or running Nest startup hooks.
function registerSchemas(connection: Connection) {
  const root = resolve(__dirname, '../src');
  const extension = __filename.endsWith('.ts') ? '.schema.ts' : '.schema.js';
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith(extension)) continue;
    const exports: Record<string, unknown> = require(resolve(root, file));
    for (const schema of Object.values(exports)) {
      if (!(schema instanceof Schema)) continue;
      const collection = schema.get('collection');
      if (!collection) continue; // Embedded schemas have no collection.
      const existing = connection.models[collection];
      if (existing && existing.schema !== schema)
        throw new Error(`Conflicting schemas for ${collection}`);
      if (!existing) connection.model(collection, schema, collection);
    }
  }
  if (!connection.models.security_rate_limits)
    throw new Error('Missing security rate-limit schema');
}

export async function checkMongoIndexes(connection: Connection, apply: boolean) {
  registerSchemas(connection);
  let missing = 0;
  let created = 0;
  const models = Object.values(connection.models);
  for (const model of models) {
    const { toCreate } = await model.diffIndexes({ indexOptionsToCreate: true });
    for (const [keys, options] of toCreate) {
      const label = `${model.collection.name} ${JSON.stringify(keys)}`;
      if (!apply) {
        console.warn(`Missing or mismatched index: ${label}`);
        missing++;
        continue;
      }
      // Never use syncIndexes here. Existing indexes may be managed separately.
      try {
        await model.collection.createIndex(keys, options);
        created++;
      } catch (error) {
        const code = (error as { code?: number }).code;
        console.error(`Cannot create index: ${label} (MongoDB code ${code ?? 'unknown'})`);
      }
    }
    if (apply && toCreate.length) missing += (await model.diffIndexes()).toCreate.length;
  }
  return { collections: models.length, created, missing };
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  const connection = await createConnection(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const result = await checkMongoIndexes(connection, process.argv.includes('--apply'));
    console.info(result);
    if (result.missing) process.exitCode = 1;
  } finally {
    await connection.close();
  }
}

if (require.main === module) {
  void main().catch((error: Error) => {
    console.error('MongoDB index verification failed', error.name);
    process.exitCode = 1;
  });
}
