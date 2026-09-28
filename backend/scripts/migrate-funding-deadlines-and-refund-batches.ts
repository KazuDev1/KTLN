import 'dotenv/config';
import { createConnection } from 'mongoose';

const DEFAULT_DURATION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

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
    const settings = await database.collection('system_settings').findOne({ section: 'funding' });
    const configuredDays = Number(settings?.value?.fundingDurationDays ?? DEFAULT_DURATION_DAYS);
    const durationDays = Number.isInteger(configuredDays) && configuredDays >= 1 && configuredDays <= 365
      ? configuredDays
      : DEFAULT_DURATION_DAYS;
    const now = new Date();
    let migrated = 0;
    const cursor = database.collection('loans').find({
      status: 'FUNDING',
      $or: [
        { fundingStartedAt: null },
        { fundingStartedAt: { $exists: false } },
        { fundingExpiresAt: null },
        { fundingExpiresAt: { $exists: false } },
      ],
    }).project({
      id: 1,
      approvedAt: 1,
      updatedAt: 1,
      createdAt: 1,
      fundingStartedAt: 1,
      fundingExpiresAt: 1,
      fundingDurationDays: 1,
      fundingExtensionHistory: 1,
    });

    for await (const loan of cursor) {
      const loanDuration = Number(loan.fundingDurationDays ?? durationDays);
      const snapshotDurationDays = Number.isInteger(loanDuration) && loanDuration >= 1 && loanDuration <= 365
        ? loanDuration
        : durationDays;
      const existingStart = loan.fundingStartedAt ? new Date(loan.fundingStartedAt) : null;
      const existingExpiry = loan.fundingExpiresAt ? new Date(loan.fundingExpiresAt) : null;
      const historicalStart = [existingStart, loan.approvedAt, loan.updatedAt, loan.createdAt]
        .map((value) => value ? new Date(value) : null)
        .find((value) => value && Number.isFinite(value.getTime())) as Date | undefined;
      let startedAt = historicalStart ?? now;
      let expiresAt = existingExpiry && Number.isFinite(existingExpiry.getTime())
        ? existingExpiry
        : new Date(startedAt.getTime() + snapshotDurationDays * DAY_MS);
      // If the deadline is missing, never let a legacy backfill instantly
      // expire a loan; grant one full safe window from migration time.
      if ((!existingExpiry || !Number.isFinite(existingExpiry.getTime())) && expiresAt <= now) {
        startedAt = now;
        expiresAt = new Date(now.getTime() + snapshotDurationDays * DAY_MS);
      }
      await database.collection('loans').updateOne(
        {
          _id: loan._id,
          status: 'FUNDING',
          $or: [
            { fundingStartedAt: null },
            { fundingStartedAt: { $exists: false } },
            { fundingExpiresAt: null },
            { fundingExpiresAt: { $exists: false } },
          ],
        },
        {
          $set: {
            fundingStartedAt: startedAt,
            fundingExpiresAt: expiresAt,
            fundingDurationDays: snapshotDurationDays,
            fundingExtensionHistory: loan.fundingExtensionHistory ?? [],
          },
        },
      );
      migrated += 1;
    }

    await database.collection('loans').createIndex({ status: 1, fundingExpiresAt: 1 });
    const batches = database.collection('refund_batches');
    await batches.createIndex({ loanId: 1, reason: 1 }, { unique: true });
    await batches.createIndex({ status: 1, updatedAt: 1 });
    const items = database.collection('refund_items');
    await items.createIndex({ batchId: 1, investmentId: 1 }, { unique: true });
    await items.createIndex({ externalReference: 1 }, { unique: true });
    await items.createIndex({ batchId: 1, status: 1, updatedAt: 1 });
    console.info(`Funding deadline backfill complete: ${migrated} legacy FUNDING loans; duration=${durationDays} days.`);
    console.info('Safety strategy: legacy rows whose estimated deadline was already past receive a fresh configured window from migration time.');
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Funding deadline migration failed');
  process.exitCode = 1;
});
