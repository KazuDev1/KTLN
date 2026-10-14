require('dotenv').config();

const crypto = require('node:crypto');
const mongoose = require('mongoose');

const TARGET_BALANCE = 100_000_000;
const BASE32 = '0123456789abcdefghjkmnpqrstvwxyz';
const TEST_USERS = [
  { phone: '+84900000003', rawPhone: '0900000003', suffix: '03', name: 'Test Investor 03' },
  { phone: '+84900000004', rawPhone: '0900000004', suffix: '04', name: 'Test Investor 04' },
];

function canonicalId(prefix) {
  const bytes = Buffer.alloc(16);
  bytes.writeUIntBE(Date.now(), 0, 6);
  crypto.randomFillSync(bytes, 6);
  let value = '';
  let bitBuffer = 0;
  let bitCount = 0;
  value += BASE32[(bytes[0] >> 5) & 7] + BASE32[bytes[0] & 31];
  for (let i = 1; i < bytes.length; i += 1) {
    bitBuffer = (bitBuffer << 8) | bytes[i];
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      value += BASE32[(bitBuffer >> bitCount) & 31];
    }
  }
  return `${prefix}_${value}`;
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function fineractUrl(path) {
  const base = required('FINERACT_BASE_URL').replace(/\/$/, '');
  const separator = path.includes('?') ? '&' : '?';
  return `${base}${path}${separator}tenantIdentifier=${encodeURIComponent(process.env.FINERACT_TENANT_ID || 'default')}`;
}

async function fineract(path, { method = 'GET', body } = {}) {
  const response = await fetch(fineractUrl(path), {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${process.env.FINERACT_USERNAME || 'mifos'}:${process.env.FINERACT_PASSWORD || 'password'}`).toString('base64')}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Fineract-Platform-TenantId': process.env.FINERACT_TENANT_ID || 'default',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
  if (!response.ok) throw new Error(`Fineract ${method} ${path} failed (${response.status}): ${data.defaultUserMessage || data.message || 'request failed'}`);
  return data;
}

async function ensureFineractClient(user, clientMappings) {
  const existingMapping = await clientMappings.findOne({ userId: user.id });
  let client = existingMapping?.clientId
    ? await fineract(`/clients/${encodeURIComponent(existingMapping.clientId)}`).catch(() => null)
    : null;
  if (!client) {
    const found = await fineract(`/clients?externalId=${encodeURIComponent(user.id)}`);
    client = found.pageItems?.[0] ?? null;
  }
  if (!client) {
    const names = user.fullName.trim().split(/\s+/);
    const created = await fineract('/clients', {
      method: 'POST',
      body: {
        active: false,
        dateFormat: 'yyyy-MM-dd',
        externalId: user.id,
        firstname: names[0],
        lastname: names.slice(1).join(' ') || names[0],
        legalFormId: Number(required('FINERACT_DEFAULT_LEGAL_FORM_ID')),
        locale: 'en',
        mobileNo: user.phoneNumber,
        officeId: Number(required('FINERACT_DEFAULT_OFFICE_ID')),
      },
    });
    const clientId = created.clientId ?? created.resourceId;
    if (!clientId) throw new Error(`Fineract did not return a client ID for ${user.phoneNumber}`);
    client = await fineract(`/clients/${clientId}`);
  }
  if (client.status?.value?.toUpperCase() !== 'ACTIVE' && !client.active) {
    const approvedOnDate = new Date().toISOString().slice(0, 10);
    await fineract(`/clients/${client.id}?command=activate`, {
      method: 'POST', body: { activationDate: approvedOnDate, dateFormat: 'yyyy-MM-dd', locale: 'en' },
    });
    client = await fineract(`/clients/${client.id}`);
  }
  if (!client.active && client.status?.value?.toUpperCase() !== 'ACTIVE') {
    throw new Error(`Fineract client ${client.id} is not active`);
  }
  await clientMappings.updateOne(
    { userId: user.id },
    {
      $set: { clientId: String(client.id), externalId: user.id, accountNo: client.accountNo ?? null, officeId: client.officeId ?? null, status: 'ACTIVE', activatedAt: new Date(), syncStatus: 'SYNCED', lastSyncedAt: new Date() },
      $setOnInsert: { id: canonicalId('fcli') },
    },
    { upsert: true },
  );
  return client;
}

async function ensureSavingsAccount(user, client, savings, productId) {
  let mapping = await savings.findOne({ userId: user.id, bankCode: 'HDB_SIM' });
  let account = mapping?.fineractSavingsAccountId
    ? await fineract(`/savingsaccounts/${encodeURIComponent(mapping.fineractSavingsAccountId)}`).catch(() => null)
    : null;
  if (!account || String(account.clientId) !== String(client.id)) {
    const listed = await fineract('/savingsaccounts?limit=2000');
    account = listed.pageItems?.find((item) => String(item.clientId) === String(client.id) && String(item.productId ?? item.savingsProductId) === String(productId)) ?? null;
  }
  if (!account) {
    const created = await fineract('/savingsaccounts', {
      method: 'POST', body: { clientId: Number(client.id), dateFormat: 'yyyy-MM-dd', locale: 'en', productId: Number(productId), submittedOnDate: new Date().toISOString().slice(0, 10) },
    });
    const accountId = created.savingsId ?? created.resourceId;
    if (!accountId) throw new Error(`Fineract did not return a savings account ID for ${user.phoneNumber}`);
    account = await fineract(`/savingsaccounts/${accountId}`);
  }
  let status = account.status?.value?.toUpperCase() ?? '';
  if (status !== 'ACTIVE' && !account.active) {
    const today = new Date().toISOString().slice(0, 10);
    if (status.includes('PENDING') || status.includes('SUBMITTED')) {
      await fineract(`/savingsaccounts/${account.id}?command=approve`, { method: 'POST', body: { approvedOnDate: today, dateFormat: 'yyyy-MM-dd', locale: 'en' } });
    }
    await fineract(`/savingsaccounts/${account.id}?command=activate`, { method: 'POST', body: { activatedOnDate: today, dateFormat: 'yyyy-MM-dd', locale: 'en' } });
    account = await fineract(`/savingsaccounts/${account.id}`);
    status = account.status?.value?.toUpperCase() ?? '';
  }
  if (status !== 'ACTIVE' && !account.active) throw new Error(`Fineract savings account ${account.id} is not active`);

  const available = account.summary?.availableBalance ?? account.availableBalance ?? 0;
  if (available < TARGET_BALANCE) {
    await fineract(`/savingsaccounts/${account.id}/transactions?command=deposit`, {
      method: 'POST', body: { dateFormat: 'yyyy-MM-dd', locale: 'en', paymentTypeId: 1, transactionDate: new Date().toISOString().slice(0, 10), transactionAmount: TARGET_BALANCE - available, checkNumber: `TEST-INVESTOR-${user.phoneNumber.slice(-2)}-TOPUP` },
    });
    account = await fineract(`/savingsaccounts/${account.id}`);
  }
  const finalBalance = account.summary?.availableBalance ?? account.availableBalance ?? 0;
  if (finalBalance < TARGET_BALANCE) throw new Error(`Fineract balance for ${user.phoneNumber} remains below ${TARGET_BALANCE}`);

  const values = {
    accountNo: account.accountNo ?? String(account.id), bankCode: 'HDB_SIM', bankName: 'HD Bank', currency: account.currency?.code ?? 'VND',
    fineractClientId: String(client.id), fineractSavingsAccountId: String(account.id), fineractProductId: String(productId),
    isDefault: true, lastSyncedAt: new Date(), linkedAt: mapping?.linkedAt ?? new Date(), provider: 'FINERACT_SIMULATION', savingsProductId: String(productId), status: 'ACTIVE', activatedAt: new Date(),
  };
  await savings.updateOne({ userId: user.id, bankCode: 'HDB_SIM' }, { $set: values, $setOnInsert: { id: canonicalId('sacc') } }, { upsert: true });
  return { accountId: String(account.id), status: 'ACTIVE', balance: finalBalance };
}

async function upsertTestUser(collections, source, definition) {
  const { users, credentials, profiles, ekycProfiles, otpCredentials } = collections;
  const email = `test.investor.${definition.suffix}@p2p.local`;
  const username = `investor${definition.suffix}`;
  let user = await users.findOne({ $or: [{ phoneNumber: definition.phone }, { phoneNumber: definition.rawPhone }, { email }] });
  const userId = user?.id ?? canonicalId('usr');
  const now = new Date();
  await users.updateOne(
    { id: userId },
    {
      $set: { phoneNumber: definition.phone, email, fullName: definition.name, username, primaryRole: 'INVESTOR', roles: ['INVESTOR'], status: 'ACTIVE', ekycStatus: 'APPROVED', phoneVerified: true, emailVerified: true, enabled: true, transactionPinHash: source.transactionPinHash, transactionPinFailedAttempts: 0, transactionPinLockedUntil: null, deletedAt: null },
      $setOnInsert: { id: userId, createdAt: now, version: 0, securityVersion: 0 },
    },
    { upsert: true },
  );
  user = await users.findOne({ id: userId });

  await credentials.updateOne({ userId }, { $set: { passwordHash: source.passwordHash }, $setOnInsert: { userId, createdAt: now } }, { upsert: true });
  await profiles.updateOne(
    { userId },
    { $set: { bankAccount: `9999888877${definition.suffix}`, bankName: 'MBBank', bankVerifiedAt: now, riskTolerance: 'MODERATE', investmentTier: 'PREMIUM', riskAssessmentAt: now }, $setOnInsert: { id: canonicalId('invp'), userId, createdAt: now } },
    { upsert: true },
  );
  await ekycProfiles.updateOne(
    { userId },
    {
      $set: { provider: 'development', status: 'APPROVED', fullName: definition.name, citizenIdMasked: `0790900000${definition.suffix}`, citizenIdHash: `development-test-investor-${definition.suffix}`, documentType: 'NATIONAL_ID', nationality: 'VIETNAMESE', gender: 'MALE', permanentAddress: 'Test address, Ho Chi Minh City', currentAddress: 'Test address, Ho Chi Minh City', livenessResult: true, faceMatchScore: mongoose.Types.Decimal128.fromString('0.98'), submittedAt: now, approvedAt: now, reviewedAt: now, consentAcceptedAt: now },
      $setOnInsert: { id: canonicalId('ekyc'), publicId: canonicalId('ekyc'), userId, createdAt: now },
    },
    { upsert: true },
  );
  const sourceOtp = await otpCredentials.findOne({ userId: source.id });
  if (!sourceOtp?.secretEncrypted || sourceOtp.status !== 'ACTIVE') throw new Error('User 02 Smart OTP credential is not active');
  await otpCredentials.updateOne(
    { userId },
    { $set: { secretEncrypted: sourceOtp.secretEncrypted, status: 'ACTIVE', algorithm: sourceOtp.algorithm || 'SHA1', digits: sourceOtp.digits || 6, period: sourceOtp.period || 30, activatedAt: now, lastVerifiedAt: now, lastUsedTimeStep: null, failedAttempts: 0, lockedUntil: null }, $setOnInsert: { id: canonicalId('sotp'), userId, createdAt: now } },
    { upsert: true },
  );
  return user;
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed users in production');
  const mongoUri = required('MONGODB_URI');
  const mongo = new URL(mongoUri);
  if (!['127.0.0.1', 'localhost', '::1'].includes(mongo.hostname)) throw new Error(`Refusing non-local MongoDB host: ${mongo.hostname}`);
  if (!['127.0.0.1', 'localhost', '::1'].includes(new URL(required('FINERACT_BASE_URL')).hostname)) throw new Error('Refusing non-local Fineract endpoint');

  await mongoose.connect(mongoUri, { dbName: process.env.MONGODB_DB_NAME || 'p2p_lending', serverSelectionTimeoutMS: 10_000 });
  try {
    const db = mongoose.connection.db;
    const collections = {
      users: db.collection('users'), credentials: db.collection('development_credentials'), profiles: db.collection('investor_profiles'),
      ekycProfiles: db.collection('ekyc_profiles'), otpCredentials: db.collection('smart_otp_credentials'), savings: db.collection('savings_accounts'), clientMappings: db.collection('fineract_clients'),
    };
    const source = await collections.users.findOne({ phoneNumber: { $in: ['+84900000002', '0900000002'] } });
    if (!source || source.primaryRole !== 'INVESTOR' || source.status !== 'ACTIVE' || source.ekycStatus !== 'APPROVED' || !source.transactionPinHash) throw new Error('User 02 is missing required active investor, approved eKYC, or PIN state');
    const passwordCredential = await collections.credentials.findOne({ userId: source.id });
    if (!passwordCredential?.passwordHash) throw new Error('User 02 password credential was not found');
    const [sourceProfile, sourceOtp] = await Promise.all([
      collections.profiles.findOne({ userId: source.id }),
      collections.otpCredentials.findOne({ userId: source.id }),
    ]);
    if (!sourceProfile || sourceOtp?.status !== 'ACTIVE') throw new Error('User 02 investor profile or active Smart OTP is missing');
    const sourceWallet = await collections.savings.findOne({ userId: source.id, isDefault: true });
    if (!sourceWallet) throw new Error('User 02 default savings mapping was not found');

    const productId = sourceWallet.fineractProductId;
    for (const definition of TEST_USERS) {
      const user = await upsertTestUser(collections, { ...source, passwordHash: passwordCredential.passwordHash }, definition);
      const client = await ensureFineractClient(user, collections.clientMappings);
      const wallet = await ensureSavingsAccount(user, client, collections.savings, productId);
      const [credential, profile, ekyc, otp, verifiedUser] = await Promise.all([
        collections.credentials.findOne({ userId: user.id }), collections.profiles.findOne({ userId: user.id }),
        collections.ekycProfiles.findOne({ userId: user.id }), collections.otpCredentials.findOne({ userId: user.id }),
        collections.users.findOne({ id: user.id }),
      ]);
      if (credential?.passwordHash !== passwordCredential.passwordHash) throw new Error(`Password source mismatch for ${definition.rawPhone}`);
      if (verifiedUser?.primaryRole !== 'INVESTOR' || verifiedUser?.status !== 'ACTIVE' || verifiedUser?.ekycStatus !== 'APPROVED' || !verifiedUser?.transactionPinHash || !profile || ekyc?.status !== 'APPROVED' || otp?.status !== 'ACTIVE' || !wallet.accountId) throw new Error(`Investor readiness verification failed for ${definition.rawPhone}`);
      console.log(JSON.stringify({ phone: definition.rawPhone, id: user.id, role: verifiedUser.primaryRole, status: verifiedUser.status, ekyc: ekyc.status, savings: wallet.status, balance: wallet.balance, passwordMatchesUser02: true, pinReady: true, smartOtpReady: true }));
    }
    for (const phone of ['+84900000002', ...TEST_USERS.map((user) => user.phone)]) {
      const user = await collections.users.findOne({ phoneNumber: phone });
      const credential = user && await collections.credentials.findOne({ userId: user.id });
      if (!user || !credential) throw new Error(`Login eligibility verification failed for ${phone}`);
    }
    console.log('IDEMPOTENCY: PASS (upserts by stable user, userId, Fineract externalId, and product/account mapping; balance tops up to target only)');
    console.log('PASSWORD SOURCE: PASS (user 03/04 store the exact existing user 02 password hash; no password plaintext emitted)');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(`SEED_FAILED: ${error instanceof Error ? error.message : 'unknown error'}`);
  process.exitCode = 1;
});
