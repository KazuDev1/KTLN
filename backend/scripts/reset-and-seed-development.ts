import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { createHash } from 'crypto';

import { AppModule } from '../src/app.module';
import { AuthService } from '../src/modules/auth/auth.service';
import { RegistrationRole } from '../src/modules/auth/dto/register.dto';
import { BankingService } from '../src/modules/banking/banking.service';
import { FineractService } from '../src/modules/fineract/fineract.service';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import { generateTotp } from '../src/common/utils/totp';
import { User } from '../src/modules/users/schemas/user.schema';
import { UserDevice } from '../src/modules/auth/schemas/user-device.schema';
import { BorrowerProfile } from '../src/modules/borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '../src/modules/investor/schemas/investor-profile.schema';
import { EkycProfile } from '../src/modules/ekyc/schemas/ekyc-profile.schema';
import { SmartOtpCredential } from '../src/modules/auth/schemas/smart-otp-credential.schema';
import { RegistrationJob } from '../src/modules/auth/schemas/registration-job.schema';
import { FineractClientMapping } from '../src/modules/fineract/schemas/fineract-client.schema';
import { SavingsAccount } from '../src/modules/fineract/schemas/savings-account.schema';
import { generateCanonicalId } from '../src/common/utils/id-generator';
import { SIMULATED_BANK } from '../src/modules/banking/constants/banking.constants';

const PASSWORD = 'TestClient123@';
const PIN = '123456';
const REGISTRATION_OTP = '123456';

const USERS = {
  borrower: {
    email: 'borrower@p2p.local',
    fullName: 'Nguyễn Quang Huy',
    phoneNumber: '0900000001',
    role: RegistrationRole.BORROWER,
  },
  investor: {
    email: 'investor@p2p.local',
    fullName: 'Lê Mẫn Nghi',
    phoneNumber: '0900000002',
    role: RegistrationRole.INVESTOR,
  },
} as const;

const CLEAN_COLLECTIONS = [
  'refresh_tokens',
  'user_devices',
  'borrower_profiles',
  'investor_profiles',
  'registration_jobs',
  'development_credentials',
  'smart_otp_credentials',
  'ekyc_profiles',
  'ekyc_sessions',
  'ekyc_documents',
  'ekyc_webhook_events',
  'loans',
  'loan_supporting_documents',
  'investments',
  'payments',
  'contracts',
  'smart_ca_signing_transactions',
  'financial_movements',
  'notifications',
  'fineract_clients',
  'savings_accounts',
  'audit_logs',
  'users',
] as const;

type SeededUser = {
  id: string;
  phoneNumber: string;
  role: RegistrationRole;
};

function isLocalHost(value: string, label: string): void {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`ABORTED — ENVIRONMENT NOT CONFIRMED AS DEVELOPMENT: invalid ${label}`);
  }
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) {
    throw new Error(`ABORTED — ENVIRONMENT NOT CONFIRMED AS DEVELOPMENT: ${label} is not local`);
  }
}

function assertDevelopmentEnvironment(): void {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const identityProvider = process.env.IDENTITY_PROVIDER ?? 'development';
  const fineractProvider = process.env.FINERACT_PROVIDER ?? 'development';
  const mongoUri = process.env.MONGODB_URI;

  if (
    nodeEnv === 'production' ||
    identityProvider !== 'development' ||
    fineractProvider !== 'development'
  ) {
    throw new Error('ABORTED — ENVIRONMENT NOT CONFIRMED AS DEVELOPMENT.');
  }
  if (!mongoUri) throw new Error('ABORTED — MONGODB_URI is required.');

  isLocalHost(mongoUri, 'MongoDB');
  if (process.env.KEYCLOAK_BASE_URL) {
    isLocalHost(process.env.KEYCLOAK_BASE_URL, 'Keycloak');
  }
  if (process.env.FINERACT_BASE_URL) {
    isLocalHost(process.env.FINERACT_BASE_URL, 'Fineract');
  }
}

function model<T>(app: { get: <U>(token: string) => U }, name: string): Model<T> {
  return app.get<Model<T>>(getModelToken(name));
}

async function configureEkyc(
  users: Model<User>,
  ekycProfiles: Model<EkycProfile>,
  user: SeededUser,
  dateOfBirth: Date,
  citizenId: string,
): Promise<void> {
  await users.updateOne(
    { id: user.id },
    { $set: { dateOfBirth, ekycStatus: 'APPROVED', gender: 'OTHER' } },
  ).exec();

  const now = new Date();
  await ekycProfiles.findOneAndUpdate(
    { userId: user.id },
    {
      $set: {
        approvedAt: now,
        citizenIdHash: createHash('sha256').update(citizenId).digest('hex'),
        citizenIdMasked: `TEST-${user.role}-0001`,
        consentAcceptedAt: now,
        currentAddress: 'Development test address',
        dateOfBirth,
        documentType: 'NATIONAL_ID',
        faceMatchScore: Types.Decimal128.fromString('0.98'),
        fullName: user.role === 'BORROWER' ? USERS.borrower.fullName : USERS.investor.fullName,
        gender: 'OTHER',
        livenessResult: true,
        nationality: 'VIETNAMESE',
        permanentAddress: 'Development test address',
        provider: 'development',
        reviewedAt: now,
        status: 'APPROVED',
        submittedAt: now,
      },
      $setOnInsert: {
        id: `ekyc_${user.id.slice(4)}`,
        publicId: `ekyc_${user.id.slice(4)}`,
        userId: user.id,
      },
    },
    { returnDocument: 'after', runValidators: true, upsert: true },
  ).exec();
}

async function configureSmartOtp(
  auth: AuthService,
  users: Model<User>,
  credentials: Model<SmartOtpCredential>,
  user: SeededUser,
): Promise<void> {
  await auth.setTransactionPin(user.id, {
    confirmPin: PIN,
    currentPassword: PASSWORD,
    pin: PIN,
  });

  const activation = await auth.activateSmartOtp(user.id);
  await auth.confirmSmartOtpActivation(user.id, {
    activationId: activation.activationId,
    otp: generateTotp(activation.secret),
  });

  const [credential, storedUser] = await Promise.all([
    credentials.findOne({ userId: user.id }).exec(),
    users.findOne({ id: user.id }).select('+transactionPinHash').exec(),
  ]);
  if (!credential || credential.status !== 'ACTIVE') {
    throw new Error(`Smart OTP seed failed for ${user.role}`);
  }
  if (!storedUser?.transactionPinHash) {
    throw new Error(`Transaction PIN seed failed for ${user.role}`);
  }
  const hasher = new Pbkdf2PasswordHasher();
  if (!(await hasher.compare(PIN, storedUser.transactionPinHash))) {
    throw new Error(`Transaction PIN verification failed for ${user.role}`);
  }
}

async function configureTestDevice(
  userDevices: Model<UserDevice>,
  user: SeededUser,
): Promise<void> {
  await userDevices.findOneAndUpdate(
    { userId: user.id },
    {
      $set: {
        biometricEnabled: false,
        deviceId: `kltn-test-device-${user.role.toLowerCase()}`,
        deviceName: 'KLTN Development Test Device',
        lastUsedAt: new Date(),
        platform: 'ANDROID',
        revokedAt: null,
        userId: user.id,
      },
      $setOnInsert: { id: generateCanonicalId('dev') },
    },
    { returnDocument: 'after', runValidators: true, upsert: true },
  ).exec();
}

async function registerUser(
  auth: AuthService,
  definition: (typeof USERS)[keyof typeof USERS],
  idempotencyKey: string,
): Promise<SeededUser> {
  const result = await auth.register({
    acceptedPrivacyPolicy: true,
    acceptedTerms: true,
    dateOfBirth: new Date('1990-01-01T00:00:00.000Z'),
    email: definition.email,
    fullName: definition.fullName,
    idempotencyKey,
    otpCode: REGISTRATION_OTP,
    password: PASSWORD,
    phoneNumber: definition.phoneNumber,
    role: definition.role,
    confirmPassword: PASSWORD,
  });
  const user = result as { id?: string; phoneNumber?: string };
  if (!user.id || !user.phoneNumber) {
    throw new Error(`Registration seed did not return a user for ${definition.role}`);
  }
  return { id: user.id, phoneNumber: user.phoneNumber, role: definition.role };
}

async function main(): Promise<void> {
  assertDevelopmentEnvironment();

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });
  try {
    const config = app.get(ConfigService);
    if (config.get<string>('app.environment') === 'production') {
      throw new Error('ABORTED — ENVIRONMENT NOT CONFIRMED AS DEVELOPMENT.');
    }

    const connection = app.get<Connection>(getConnectionToken());
    const database = connection.db;
    if (!database) throw new Error('MongoDB database connection is unavailable');

    const existingCollections = new Set(
      (await database.listCollections({}, { nameOnly: true }).toArray()).map(
        (item) => item.name,
      ),
    );
    const cleanupCounts: Record<string, number> = {};
    for (const collectionName of CLEAN_COLLECTIONS) {
      if (!existingCollections.has(collectionName)) {
        cleanupCounts[collectionName] = 0;
        continue;
      }
      const result = await database.collection(collectionName).deleteMany({});
      cleanupCounts[collectionName] = result.deletedCount;
    }

    const users = model<User>(app, User.name);
    const borrowerProfiles = model<BorrowerProfile>(app, BorrowerProfile.name);
    const investorProfiles = model<InvestorProfile>(app, InvestorProfile.name);
    const ekycProfiles = model<EkycProfile>(app, EkycProfile.name);
    const smartOtpCredentials = model<SmartOtpCredential>(app, SmartOtpCredential.name);
    const userDevices = model<UserDevice>(app, UserDevice.name);
    const registrationJobs = model<RegistrationJob>(app, RegistrationJob.name);
    const fineractClients = model<FineractClientMapping>(app, FineractClientMapping.name);
    const savingsAccounts = model<SavingsAccount>(app, SavingsAccount.name);
    const auth = app.get(AuthService);
    const banking = app.get(BankingService);
    const fineract = app.get(FineractService);

    const borrower = await registerUser(auth, USERS.borrower, 'seed-dev-borrower-20260906');
    const investor = await registerUser(auth, USERS.investor, 'seed-dev-investor-20260906');

    await configureEkyc(users, ekycProfiles, borrower, new Date('1990-01-01T00:00:00.000Z'), 'TEST-BORROWER-0001');
    await configureEkyc(users, ekycProfiles, investor, new Date('1990-02-02T00:00:00.000Z'), 'TEST-INVESTOR-0002');
    await configureSmartOtp(auth, users, smartOtpCredentials, borrower);
    await configureSmartOtp(auth, users, smartOtpCredentials, investor);
    await configureTestDevice(userDevices, borrower);
    await configureTestDevice(userDevices, investor);

    await borrowerProfiles.updateOne(
      { userId: borrower.id },
      {
        $set: {
          creditHistoryLengthYears: 5,
          creditScore: 700,
          debtGroup: 1,
          employerName: 'Development Test Company',
          employmentLengthYears: 5,
          employmentStatus: 'EMPLOYED',
          hasPriorDefault: false,
          homeOwnership: 'RENT',
          monthlyIncome: Types.Decimal128.fromString('30000000'),
        },
      },
    ).exec();

    const borrowerAccount = await banking.ensureDefaultSavingsAccountForUser(borrower.id);
    const investorAccount = await banking.ensureDefaultSavingsAccountForUser(investor.id);
    await investorProfiles.updateOne(
      { userId: investor.id },
      {
        $set: {
          bankAccount: investorAccount.accountNoMasked,
          bankName: investorAccount.bankName,
          bankVerifiedAt: new Date(),
          investmentTier: 'STANDARD',
          riskAssessmentAt: new Date(),
          riskTolerance: 'MODERATE',
        },
      },
    ).exec();

    const [borrowerClient, investorClient, borrowerJob, investorJob, borrowerMapping, investorMapping, borrowerSavingsMapping, investorSavingsMapping] = await Promise.all([
      fineract.findClient(borrower.id),
      fineract.findClient(investor.id),
      registrationJobs.findOne({ userId: borrower.id }).lean().exec(),
      registrationJobs.findOne({ userId: investor.id }).lean().exec(),
      fineractClients.findOne({ userId: borrower.id }).lean().exec(),
      fineractClients.findOne({ userId: investor.id }).lean().exec(),
      savingsAccounts.findOne({ userId: borrower.id }).lean().exec(),
      savingsAccounts.findOne({ userId: investor.id }).lean().exec(),
    ]);
    const [borrowerAccounts, investorAccounts, settlement] = await Promise.all([
      banking.listAccounts(borrower.id),
      banking.listAccounts(investor.id),
      fineract.getSavingsAccount(fineract.getSettlementSavingsAccountId()),
    ]);

    await Promise.all([
      registrationJobs.updateOne(
        { userId: borrower.id },
        {
          $set: {
            fineractClientId: borrowerClient?.id ?? null,
            fineractSavingsAccountId: borrowerAccount.id,
            status: 'COMPLETED',
          },
        },
      ).exec(),
      registrationJobs.updateOne(
        { userId: investor.id },
        {
          $set: {
            fineractClientId: investorClient?.id ?? null,
            fineractSavingsAccountId: investorAccount.id,
            status: 'COMPLETED',
          },
        },
      ).exec(),
    ]);

    const userDocs = await users
      .find({})
      .select('phoneNumber primaryRole status enabled ekycStatus')
      .lean()
      .exec();

    if (!borrowerClient || borrowerClient.status !== 'ACTIVE') throw new Error('Borrower Fineract client is not ACTIVE');
    if (!investorClient || investorClient.status !== 'ACTIVE') throw new Error('Investor Fineract client is not ACTIVE');
    if (borrowerAccount.availableBalance !== 0) throw new Error('Borrower baseline balance is not 0 VND');
    if (investorAccount.availableBalance !== 100_000_000) throw new Error('Investor baseline balance is not 100,000,000 VND');
    if (borrowerAccounts.accounts.length !== 1 || investorAccounts.accounts.length !== 1) throw new Error('Each user must have exactly one linked savings account');
    if (!settlement || settlement.active !== true || settlement.currencyCode !== 'VND') throw new Error('Settlement savings account is not ready');
    if (borrowerJob?.status !== 'COMPLETED' || investorJob?.status !== 'COMPLETED') throw new Error('Registration jobs are not COMPLETED');
    if (borrowerMapping?.status !== 'ACTIVE' || investorMapping?.status !== 'ACTIVE') throw new Error('Fineract client mappings are not ACTIVE');
    for (const [user, expectedRole] of [[borrower, 'BORROWER'], [investor, 'INVESTOR']] as const) {
      const storedUser = userDocs.find((candidate) => candidate.phoneNumber === user.phoneNumber);
      if (
        !storedUser ||
        storedUser.primaryRole !== expectedRole ||
        storedUser.status !== 'ACTIVE' ||
        storedUser.enabled !== true ||
        storedUser.ekycStatus !== 'APPROVED'
      ) {
        throw new Error(`${expectedRole} user baseline state is invalid`);
      }
    }
    for (const mapping of [borrowerSavingsMapping, investorSavingsMapping]) {
      if (
        !mapping ||
        mapping.status !== 'ACTIVE' ||
        mapping.bankCode !== SIMULATED_BANK.code ||
        mapping.bankName !== SIMULATED_BANK.name ||
        mapping.currency !== SIMULATED_BANK.currency ||
        mapping.provider !== SIMULATED_BANK.provider ||
        mapping.isDefault !== true
      ) {
        throw new Error('Savings account mapping baseline is invalid');
      }
    }

    const postSeedAuditCleanup = await database.collection('audit_logs').deleteMany({});
    cleanupCounts.audit_logs += postSeedAuditCleanup.deletedCount;

    const applicationCounts = await Promise.all(
      ['users', 'loans', 'investments', 'payments', 'contracts', 'financial_movements', 'notifications', 'audit_logs'].map(async (name) => [
        name,
        await database.collection(name).countDocuments(),
      ] as const),
    );
    if (userDocs.length !== 2) throw new Error(`Expected exactly 2 users, found ${userDocs.length}`);

    console.info(JSON.stringify({
      cleanupCounts,
      users: {
        borrower: {
          account: borrowerAccount,
          clientId: borrowerClient.id,
          id: borrower.id,
          phoneNumber: borrower.phoneNumber,
        },
        investor: {
          account: investorAccount,
          clientId: investorClient.id,
          id: investor.id,
          phoneNumber: investor.phoneNumber,
        },
      },
      applicationCounts: Object.fromEntries(applicationCounts),
      settlement: {
        active: settlement.active,
        balance: settlement.availableBalance ?? 0,
        currency: settlement.currencyCode,
        id: settlement.id,
      },
      infrastructurePreserved: ['roles', 'permissions', 'system_settings', 'staff_users', 'staff_refresh_tokens'],
    }, null, 2));
    console.info('DEVELOPMENT TEST BASELINE READY');
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Development reset/seed failed');
  process.exitCode = 1;
});
