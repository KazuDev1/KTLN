import { loadBackendEnvironment } from './lib/load-backend-env';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { type Connection, type Model } from 'mongoose';
import { Test } from '@nestjs/testing';
import {
  MongooseModule,
  getConnectionToken,
  getModelToken,
} from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { appConfig, databaseConfig } from '../src/config/app.config';
import { validateEnv } from '../src/config/env.validation';
import {
  SmartCaSigningTransaction,
  SmartCaSigningTransactionSchema,
} from '../src/modules/contract/schemas/smart-ca-signing-transaction.schema';

async function main() {
  loadBackendEnvironment();
  if (process.env.NODE_ENV === 'production')
    throw new Error('Production test disabled');
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  // Only this uniquely named test-owned collection is written and cleaned up.
  const name = `smart_ca_test_${randomUUID().replaceAll('-', '')}`;
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        isGlobal: true,
        load: [appConfig, databaseConfig],
        validate: validateEnv,
      }),
      MongooseModule.forRootAsync({
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          uri: config.getOrThrow<string>('database.uri'),
          dbName: config.getOrThrow<string>('database.dbName'),
          serverSelectionTimeoutMS: 10000,
          retryAttempts: 0,
        }),
      }),
      MongooseModule.forFeature([
        {
          name: 'SmartCaDatabaseTest',
          schema: SmartCaSigningTransactionSchema.clone(),
          collection: name,
        },
      ]),
    ],
  }).compile();
  const connection = module.get<Connection>(getConnectionToken());
  assert.equal(connection.readyState, 1);
  const model = module.get<Model<SmartCaSigningTransaction>>(
    getModelToken('SmartCaDatabaseTest'),
  );
  try {
    await model.init();
    const transaction = await model.create({
      borrowerId: 'test-borrower',
      loanId: 'test-loan',
      contractId: 'test-contract',
      contractVersion: 1,
      contractHash: 'a'.repeat(64),
      provider: 'VNPT_SMART_CA',
      providerTransactionId: randomUUID(),
      status: 'PENDING_USER_CONFIRMATION',
      environment: 'DEVELOPMENT',
      certificateEnvironment: 'DEVELOPMENT',
      expiresAt: new Date(Date.now() - 60000),
    });
    const stored = await model.findOne({ id: transaction.id }).lean().exec();
    assert.equal(stored?.status, 'PENDING_USER_CONFIRMATION');
    assert.equal(stored?.contractHash, 'a'.repeat(64));
    const indexes = await model.collection.indexes();
    assert.equal(
      indexes.some((index) => index.expireAfterSeconds !== undefined),
      false,
    );
    await assert.rejects(
      model.create({
        ...transaction.toObject(),
        _id: undefined,
        id: undefined,
      }),
      (error: unknown) =>
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000,
    );
    const results = await Promise.all([
      model
        .updateOne(
          { id: transaction.id, status: 'PENDING_USER_CONFIRMATION' },
          { $set: { status: 'EXPIRED' } },
        )
        .exec(),
      model
        .updateOne(
          { id: transaction.id, status: 'PENDING_USER_CONFIRMATION' },
          { $set: { status: 'EXPIRED' } },
        )
        .exec(),
    ]);
    assert.equal(
      results.reduce((sum, result) => sum + result.modifiedCount, 0),
      1,
    );
    console.info(
      'PASS: NestJS + real MongoDB roundtrip, unique transaction ID, conditional transition and evidence retention.',
    );
  } finally {
    await model.collection.drop();
    await module.close();
  }
}
void main().catch((error: unknown) => {
  if (error instanceof Error && error.name === 'MongooseServerSelectionError') {
    console.error('BLOCKED_BY_DATABASE: MongoDB local is unreachable.');
    process.exitCode = 2;
    return;
  }
  if (error instanceof Error && /^[A-Za-z]+$/.test(error.name))
    console.error(`Error category: ${error.name}`);
  console.error('FAIL: isolated SmartCA database test (details suppressed).');
  process.exitCode = 1;
});
