import 'dotenv/config';
import { createConnection } from 'mongoose';

const RESERVED_STATUSES = [
  'SUBMITTED',
  'CREDIT_ASSESSMENT',
  'APPROVED',
  'FUNDING',
  'FUNDED',
];

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const database = connection.db;
    if (!database) throw new Error('MongoDB database connection is unavailable');
    const exposures = database.collection('borrower_credit_exposures');
    await exposures.createIndex({ borrowerId: 1 }, { unique: true });
    const cursor = database
      .collection('loans')
      .find({ status: { $in: RESERVED_STATUSES } })
      .project({ borrowerId: 1, id: 1, amount: 1 });
    let migrated = 0;
    for await (const loan of cursor) {
      if (!loan.borrowerId || !loan.id) continue;
      const principal = Number(loan.amount?.toString?.() ?? loan.amount ?? 0);
      if (!Number.isFinite(principal) || principal <= 0) continue;
      await exposures.updateOne(
        { borrowerId: String(loan.borrowerId) },
        {
          $setOnInsert: { borrowerId: String(loan.borrowerId) },
          $addToSet: {
            reservations: { loanId: String(loan.id), principal },
          },
        },
        { upsert: true },
      );
      migrated += 1;
    }
    console.info(`Borrower exposure reservations bootstrapped: ${migrated}`);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Borrower exposure migration failed',
  );
  process.exitCode = 1;
});
