import mongoose from 'mongoose';
import * as dotenv from 'dotenv';
import { generateReferenceCode } from '../src/common/utils/id-generator';

dotenv.config();

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/p2p_lending';

async function backfillCollection(
  db: mongoose.mongo.Db,
  collectionName: string,
  prefix: string,
) {
  const collection = db.collection(collectionName);
  const cursor = collection.find({
    $or: [{ referenceCode: { $exists: false } }, { referenceCode: null }],
  });

  let count = 0;
  while (await cursor.hasNext()) {
    const doc = await cursor.next();
    if (!doc) break;

    const date = doc.createdAt instanceof Date ? doc.createdAt : new Date();
    let updated = false;
    let attempts = 0;

    while (!updated && attempts < 5) {
      attempts++;
      const referenceCode = generateReferenceCode(prefix, date);
      try {
        await collection.updateOne(
          { _id: doc._id, referenceCode: { $in: [null, undefined] } },
          { $set: { referenceCode } },
        );
        updated = true;
        count++;
      } catch (err: any) {
        if (err.code === 11000) {
          // Duplicate key collision, retry with new code
          continue;
        }
        throw err;
      }
    }
  }

  console.log(`[Backfill] Collection '${collectionName}': successfully backfilled ${count} records with prefix '${prefix}'.`);
}

async function run() {
  console.log(`[Backfill] Connecting to MongoDB: ${MONGO_URI}...`);
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db;

  if (!db) {
    throw new Error('Database connection not established');
  }

  console.log('[Backfill] Starting referenceCode backfill for financial collections...');
  await backfillCollection(db, 'loans', 'LN');
  await backfillCollection(db, 'investments', 'IV');
  await backfillCollection(db, 'payments', 'TX');
  await backfillCollection(db, 'contracts', 'HD');

  console.log('[Backfill] All reference codes backfilled successfully!');
  await mongoose.disconnect();
}

if (require.main === module) {
  run().catch((err) => {
    console.error('[Backfill Error]', err);
    process.exit(1);
  });
}
