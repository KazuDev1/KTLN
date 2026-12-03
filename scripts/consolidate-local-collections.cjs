const { readFileSync, writeFileSync, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const backend = join(__dirname, '..', 'backend');
const { parse } = require(join(backend, 'node_modules', 'dotenv'));
const { MongoClient, BSON } = require(join(backend, 'node_modules', 'mongoose')).mongo;
const targets = ['roles', 'permissions', 'ekyc_documents', 'reschedule_addenda'];
const args = process.argv.slice(2);
const apply = args.length === 1 && args[0] === '--confirm=p2p_lending';
const backfill = args.length === 1 && args[0] === '--backfill';

async function main() {
  if (args.length && !apply && !backfill) throw new Error('Use no arguments to preview, --backfill to copy, or --confirm=p2p_lending to retire.');
  const config = parse(readFileSync(join(backend, '.env')));
  if (config.NODE_ENV === 'production' || config.MONGODB_DB_NAME !== 'p2p_lending' ||
      !/^mongodb:\/\/(?:[^/@]+@)?127\.0\.0\.1:27017(?:[/?]|$)/.test(config.MONGODB_URI ?? '')) {
    throw new Error('Expected p2p_lending on local MongoDB.');
  }
  const client = new MongoClient(config.MONGODB_URI, { directConnection: true, serverSelectionTimeoutMS: 5000 });
  try {
    const db = client.db('p2p_lending');
    const existing = await db.listCollections().toArray();
    const sources = [];
    const updates = [];
    for (const name of targets) {
      const info = existing.find((entry) => entry.name === name);
      if (!info) continue;
      const collection = db.collection(name);
      const documents = await collection.find().toArray();
      if (['roles', 'permissions'].includes(name) && documents.length) {
        throw new Error(`Stop: ${name} contains data.`);
      }
      sources.push({ info, documents, indexes: await collection.indexes() });
      for (const { _id, ...value } of documents) {
        const identity = name === 'ekyc_documents';
        if (identity && !['FRONT', 'BACK', 'SELFIE'].includes(value.side)) throw new Error('Unexpected eKYC side.');
        const parent = db.collection(identity ? 'ekyc_sessions' : 'reschedule_requests');
        const id = identity ? value.sessionId : value.requestId;
        const path = identity ? `documents.${value.side}` : 'addendum';
        const current = await parent.findOne({ id });
        if (!current) throw new Error(`Stop: orphan in ${name}.`);
        const embedded = identity ? current.documents?.[value.side] : current.addendum;
        if (embedded) {
          if (BSON.EJSON.stringify(embedded) !== BSON.EJSON.stringify(value)) throw new Error(`Stop: conflicting embedded record in ${name}.`);
          continue;
        }
        updates.push({ parent, filter: { id, [path]: { $exists: false } }, update: { $set: { [path]: value } } });
      }
      console.log(`${name}: ${documents.length} records`);
    }
    console.log(`Collections: ${existing.length} -> ${existing.length - sources.length}; parent updates: ${updates.length}`);
    if ((!apply && !backfill) || !sources.length) return;
    if (apply && updates.length) throw new Error('Run --backfill and check the backend before retiring collections.');
    const backup = join(mkdtempSync(join(tmpdir(), 'pera-mongo-')), 'collections.ejson');
    writeFileSync(backup, BSON.EJSON.stringify(sources, { relaxed: false }), { flag: 'wx' });
    console.log(`Backup: ${backup}`);
    if (backfill) {
      await client.withSession((session) => session.withTransaction(async () => {
        for (const { parent, filter, update } of updates) {
          const result = await parent.updateOne(filter, update, { session });
          if (result.modifiedCount !== 1) throw new Error('Parent changed during migration.');
        }
      }));
      return;
    }
    for (const { info, documents } of sources) {
      const collection = db.collection(info.name);
      const current = await collection.find().sort({ _id: 1 }).toArray();
      const before = [...documents].sort((a, b) => String(a._id).localeCompare(String(b._id)));
      if (BSON.EJSON.stringify(current) !== BSON.EJSON.stringify(before)) throw new Error(`Stop: ${info.name} changed during migration.`);
    }
    for (const { info } of sources) await db.collection(info.name).drop();
    const remaining = await db.listCollections({}, { nameOnly: true }).toArray();
    if (remaining.some(({ name }) => targets.includes(name))) throw new Error('A source collection still exists.');
    console.log(`Migration verified: ${remaining.length} collections.`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
