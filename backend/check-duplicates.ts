import { connect } from 'mongoose';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function checkDuplicates() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/kltn';
  const connection = await connect(uri);
  const db = connection.connection.db;
  if (!db) {
    console.error('Database connection failed');
    process.exit(1);
  }

  const contracts = await db.collection('contracts').aggregate([
    { $match: { type: 'LOAN', loanId: { $type: 'string' } } },
    { $group: { _id: '$loanId', count: { $sum: 1 }, contracts: { $push: '$_id' } } },
    { $match: { count: { $gt: 1 } } }
  ]).toArray();

  if (contracts.length > 0) {
    console.log('DUPLICATES DETECTED:');
    console.log(JSON.stringify(contracts, null, 2));
  } else {
    console.log('NO DUPLICATES FOUND.');
  }
  
  await connection.disconnect();
}

checkDuplicates().catch(console.error);
