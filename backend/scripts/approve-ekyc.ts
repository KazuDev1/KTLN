import 'dotenv/config';
import { createConnection } from 'mongoose';

async function main() {
  let uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  if (!uri.includes('directConnection=true')) {
    uri += (uri.includes('?') ? '&' : '?') + 'directConnection=true';
  }
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
  }).asPromise();
  
  try {
    const db = connection.db;
    if (!db) throw new Error('DB is not available');
    await db.collection('users').updateMany({}, { $set: { ekycStatus: 'APPROVED' } });
    await db.collection('ekyc_profiles').updateMany({}, { $set: { status: 'APPROVED', approvedAt: new Date() } });
    console.log('Successfully approved all eKYC profiles in the database.');
  } finally {
    await connection.close();
  }
}

main().catch(console.error);
