import 'dotenv/config';
import { createConnection } from 'mongoose';
import { DEFAULT_P2P_CREDIT_SCORE } from '../src/modules/credit-score/policies/credit-score.policy';

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
  }).asPromise();
  try {
    const result = await connection.collection('borrower_profiles').updateMany(
      { $or: [{ creditScore: null }, { creditScore: { $exists: false } }] },
      { $set: { creditScore: DEFAULT_P2P_CREDIT_SCORE, creditScoreUpdatedAt: new Date() } },
    );
    console.info(`P2P Credit Score backfill updated ${result.modifiedCount} borrower profile(s).`);
  } finally {
    await connection.close();
  }
}

void main();
