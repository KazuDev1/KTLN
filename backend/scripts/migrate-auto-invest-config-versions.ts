import 'dotenv/config';
import { createConnection } from 'mongoose';
import { generateCanonicalId } from '../src/common/utils/id-generator';

function mongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  return uri;
}

async function main(): Promise<void> {
  const connection = await createConnection(mongoUri(), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const database = connection.db;
    if (!database)
      throw new Error('MongoDB database connection is unavailable');
    const mandates = database.collection('auto_invest_configs');
    const versions = database.collection('auto_invest_config_versions');
    const executions = database.collection('auto_invest_executions');

    await versions.createIndex(
      { mandateId: 1, version: 1 },
      { name: 'mandateId_1_version_1', unique: true },
    );

    const cursor = mandates.find({
      $or: [
        { currentConfigVersionId: { $exists: false } },
        { currentConfigVersionId: null },
        { currentSignedConfigVersionId: { $exists: false } },
        { currentSignedConfigVersionId: null },
      ],
    });
    let migrated = 0;
    for await (const mandate of cursor) {
      const versionNumber = Number(mandate.configVersion ?? 1);
      let stored = mandate.currentConfigVersionId
        ? await versions.findOne({ id: mandate.currentConfigVersionId })
        : null;
      if (!stored) {
        const versionId = generateCanonicalId('autocfgv');
        await versions.updateOne(
          { mandateId: mandate.id, version: versionNumber },
          {
            $setOnInsert: {
              id: versionId,
              mandateId: mandate.id,
              version: versionNumber,
              totalBudget: mandate.totalBudget,
              perLoanAmount: mandate.perLoanAmount,
              perBorrowerLimit: mandate.perBorrowerLimit,
              minInterestRate: mandate.minInterestRate,
              maxInterestRate: mandate.maxInterestRate,
              termRanges: mandate.termRanges,
              riskLevels: mandate.riskLevels,
              loanProductIds: mandate.loanProductIds,
              autoReinvest: mandate.autoReinvest ?? false,
              authorizationMethod: 'PIN_SMART_OTP',
              changeType: 'INITIAL_MANDATE',
              parentSignedVersionId: null,
              mandateDocumentHash: mandate.mandateDocumentHash,
              signedAt: mandate.signedAt,
              createdAt: mandate.updatedAt ?? mandate.createdAt ?? new Date(),
              updatedAt: mandate.updatedAt ?? new Date(),
            },
          },
          { upsert: true },
        );
        stored = await versions.findOne({
          mandateId: mandate.id,
          version: versionNumber,
        });
      }
      if (!stored) throw new Error(`Could not backfill mandate ${mandate.id}`);
      await versions.updateOne(
        {
          id: stored.id,
          $or: [
            { authorizationMethod: { $exists: false } },
            { changeType: { $exists: false } },
          ],
        },
        {
          $set: {
            authorizationMethod: 'PIN_SMART_OTP',
            changeType: 'INITIAL_MANDATE',
            parentSignedVersionId: null,
          },
        },
      );
      await mandates.updateOne(
        {
          _id: mandate._id,
          $or: [
            { currentConfigVersionId: { $in: [null, undefined] } },
            { currentSignedConfigVersionId: { $in: [null, undefined] } },
          ],
        },
        {
          $set: {
            currentConfigVersionId:
              mandate.currentConfigVersionId ?? stored.id,
            currentSignedConfigVersionId: stored.id,
          },
        },
      );
      await executions.updateMany(
        {
          configId: mandate.id,
          configVersion: versionNumber,
          $or: [
            { configVersionId: null },
            { configVersionId: { $exists: false } },
          ],
        },
        { $set: { configVersionId: stored.id } },
      );
      migrated += 1;
    }
    console.info(`Backfilled ${migrated} Auto Invest mandate(s)`);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Auto Invest migration failed',
  );
  process.exitCode = 1;
});
