// Full local business-data reset. Requires ALLOW_DESTRUCTIVE_LOCAL_RESET=true.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const net = require('node:net');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
const mongoose = require('mongoose');
const { assertLocalDockerTargets, deleteOwnedFineractLoan, deleteExactLocalArrearsRow } = require('./lib/local-test-cleanup.cjs');
const load = p => require('../dist/src/' + p + '.js');
const env = process.env;
const backendDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(backendDir, '..');
const reportPath = path.join(rootDir, 'local-test-data-reset-result.json');
const targetBalance = 100_000_000;
const specs = [
  { email: 'borrower@p2p.local', phone: '0900000001', role: 'BORROWER', password: env.SEED_BORROWER_PASSWORD || 'TestClient123@' },
  { email: 'investor@p2p.local', phone: '0900000002', role: 'INVESTOR', password: env.SEED_INVESTOR_PASSWORD || 'TestClient123@' },
];
const businessCollections = [
  'loan_applications', 'loan_application_drafts', 'loans', 'loan_supporting_documents',
  'investments', 'investor_acceptances', 'contracts', 'smart_ca_signing_transactions',
  'payments', 'financial_movements', 'investor_exit_requests', 'investment_transfers',
  'refund_batches', 'refund_items', 'overdue_ledger', 'platform_fee_transactions',
  'auto_invest_executions', 'auto_invest_budget_transactions', 'credit_score_history',
];
function assertSafety({ destructive = false } = {}) {
  assert.equal(process.argv.length, 2, 'This reset entry point takes no modes or flags');
  const configured = ['NODE_ENV', 'APP_ENV', 'APP_ENVIRONMENT'].map(k => env[k]).filter(Boolean);
  assert(configured.length > 0, 'Safety guard: explicitly set NODE_ENV/APP_ENV to development, local, or test');
  assert(configured.every(v => ['development', 'dev', 'local', 'test'].includes(v.toLowerCase())), 'Safety guard: non-local environment');
  const mongoUrl = new URL(env.MONGODB_URI);
  const fineractUrl = new URL(env.FINERACT_BASE_URL);
  assert(['localhost', '127.0.0.1', '[::1]'].includes(mongoUrl.hostname), 'Safety guard: Mongo is not localhost');
  assert(['localhost', '127.0.0.1', '[::1]'].includes(fineractUrl.hostname), 'Safety guard: Fineract is not localhost');
  assert.equal(env.MONGODB_DB_NAME, 'p2p_lending', 'Safety guard: unexpected Mongo project database');
  assert(['development', 'dev', 'local', 'test'].includes((env.IDENTITY_PROVIDER || '').toLowerCase()), 'Safety guard: identity provider is not development');
  assert.equal(env.FINERACT_PROVIDER, 'fineract', 'Safety guard: expected local Fineract provider');
  assert.equal(env.FINERACT_TENANT_ID, 'default', 'Safety guard: unexpected Fineract tenant');
  if (env.MINIO_ENDPOINT) assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.MINIO_ENDPOINT).hostname), 'Safety guard: MinIO is not localhost');
  if (destructive) {
    assert.equal(env.ALLOW_DESTRUCTIVE_LOCAL_RESET, 'true', 'Safety guard: set ALLOW_DESTRUCTIVE_LOCAL_RESET=true for apply');
    assertLocalDockerTargets();
  }
  return { environment: configured.join(','), mongo: `${mongoUrl.hostname}/${env.MONGODB_DB_NAME}`, fineract: `${fineractUrl.host} tenant=${env.FINERACT_TENANT_ID}`, identityProvider: env.IDENTITY_PROVIDER };
}

const hash = value => crypto.createHash('sha256').update(mongoose.mongo.BSON.EJSON.stringify(value)).digest('hex');
const dbConnect = () => mongoose.createConnection(env.MONGODB_URI, {
  dbName: env.MONGODB_DB_NAME, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000,
}).asPromise();
const normalizePhone = value => value?.startsWith('+84') ? `0${value.slice(3)}` : value;

async function provider(pathname, body) {
  const response = await fetch(env.FINERACT_BASE_URL.replace(/\/$/, '') + pathname, {
    method: body ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${env.FINERACT_USERNAME}:${env.FINERACT_PASSWORD}`).toString('base64')}`,
      'Fineract-Platform-TenantId': env.FINERACT_TENANT_ID,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let value = {}; try { value = JSON.parse(text); } catch {}
  assert(response.ok, `Fineract ${pathname} HTTP ${response.status}`);
  return value;
}

async function providerMethod(pathname, method, body) {
  const response = await fetch(env.FINERACT_BASE_URL.replace(/\/$/, '') + pathname, {
    method,
    headers: {
      'content-type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${env.FINERACT_USERNAME}:${env.FINERACT_PASSWORD}`).toString('base64')}`,
      'Fineract-Platform-TenantId': env.FINERACT_TENANT_ID,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text(); let value = {}; try { value = JSON.parse(text); } catch {}
  if (!response.ok) throw new Error(`Fineract ${method} ${pathname} HTTP ${response.status} ${text.slice(0, 300)}`);
  return value;
}

async function isPortListening(port) {
  return new Promise(resolve => {
    const socket = net.connect(port, '127.0.0.1');
    socket.setTimeout(750);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

async function createFinancialMovementService() {
  for (const [modulePath, className] of [
    ['loan/loan-servicing-sync.service', 'LoanServicingSyncService'],
    ['loan/credit-scoring-recovery.service', 'CreditScoringRecoveryService'],
    ['loan/funding-lifecycle.service', 'FundingLifecycleService'],
    ['auto-invest/auto-invest-worker.service', 'AutoInvestWorkerService'],
  ]) load('modules/' + modulePath)[className].prototype.onModuleInit = function () {};
  const app = await require('@nestjs/core').NestFactory.createApplicationContext(load('app.module').AppModule, { logger: false });
  const exports = load('modules/financial-movement/financial-movement.service');
  const serviceClass = Object.values(exports).find(value => typeof value === 'function');
  assert(serviceClass, 'FinancialMovementService unavailable; build backend first');
  return { app, service: app.get(serviceClass) };
}

async function reverseLoanMovements(db, loanIds, financialService) {
  if (!loanIds.length) return;
  const movements = await db.collection('financial_movements').find({
    loanId: { $in: loanIds }, status: 'COMPLETED', idempotencyKey: { $not: /^LOCAL_RESET:cleanup:/ },
  }).toArray();
  movements.sort((a, b) => Number(b.fineractTransactionId) - Number(a.fineractTransactionId));
  for (const movement of movements) {
    const key = `LOCAL_RESET:cleanup:${movement.id}`;
    await financialService.createPending({
      idempotencyKey: key, providerExternalReference: key, loanId: movement.loanId,
      fromSavingsAccountId: String(movement.toSavingsAccountId), toSavingsAccountId: String(movement.fromSavingsAccountId),
      amount: Number(movement.amount?.toString?.() ?? movement.amount), currency: movement.currency || 'VND', type: 'INVESTMENT_REFUND',
    });
    const result = await financialService.execute(key);
    assert(result?.completed, `Could not reverse completed local movement ${movement.id}`);
  }
}

async function providerLoans() {
  const all = []; let offset = 0;
  for (;;) {
    const page = await provider(`/loans?limit=200&offset=${offset}`);
    const rows = page.pageItems || [];
    all.push(...rows); offset += rows.length;
    if (!rows.length || offset >= Number(page.totalFilteredRecords || offset) || rows.length < 200) return all;
  }
}

async function canonicalState(db) {
  const users = [];
  for (const spec of specs) {
    const found = await db.collection('users').find({ email: spec.email }).toArray();
    assert.equal(found.length, 1, `Expected exactly one canonical user for ${spec.email}`);
    const user = found[0];
    assert(user.roles?.includes(spec.role), `Canonical role mismatch for ${spec.email}`);
    assert.equal(normalizePhone(user.phoneNumber), spec.phone, `Canonical phone mismatch for ${spec.email}`);
    assert.equal(user.status, 'ACTIVE', `${spec.email} is not ACTIVE`);
    assert.equal(user.ekycStatus, 'APPROVED', `${spec.email} eKYC is not APPROVED`);
    const mappingRows = await db.collection('fineract_clients').find({ userId: user.id }).toArray();
    const savingsRows = await db.collection('savings_accounts').find({ userId: user.id }).toArray();
    assert.equal(mappingRows.length, 1, `Expected one Fineract client mapping for ${spec.email}`);
    assert.equal(savingsRows.length, 1, `Expected one savings mapping for ${spec.email}`);
    const client = await provider(`/clients/${mappingRows[0].clientId}`);
    const savingsAccount = await provider(`/savingsaccounts/${savingsRows[0].fineractSavingsAccountId}`);
    assert.equal(String(client.id), String(mappingRows[0].clientId), `Fineract client mapping mismatch for ${spec.email}`);
    assert.equal(client.status?.value?.toLowerCase(), 'active', `Fineract client is not active for ${spec.email}`);
    assert.equal(String(savingsAccount.clientId), String(client.id), `Fineract savings/client mapping mismatch for ${spec.email}`);
    assert.equal(savingsAccount.status?.value?.toLowerCase(), 'active', `Fineract savings is not active for ${spec.email}`);
    users.push({ ...spec, user, mapping: mappingRows[0], savings: savingsRows[0] });
  }
  const endUsers = await db.collection('users').countDocuments({ roles: { $in: ['BORROWER', 'INVESTOR'] } });
  assert.equal(endUsers, 2, `Expected only the two canonical end-users; found ${endUsers}`);
  return users;
}

async function counts(db) {
  const names = new Set((await db.listCollections().toArray()).map(x => x.name));
  const result = {};
  for (const name of businessCollections) result[name] = names.has(name) ? await db.collection(name).countDocuments({}) : 0;
  for (const name of ['notifications', 'audit_logs', 'borrower_credit_exposures', 'auto_invest_configs', 'users', 'borrower_profiles', 'investor_profiles']) {
    result[name] = names.has(name) ? await db.collection(name).countDocuments({}) : 0;
  }
  return result;
}

function snapshotIndexes(db) { return db.listCollections().toArray().then(async rows => {
  const out = {};
  for (const row of rows) out[row.name] = await db.collection(row.name).indexes();
  return out;
}); }

async function saveObjectBackup(s3, bucket, key, backupDir) {
  const { GetObjectCommand } = require('@aws-sdk/client-s3');
  const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = Buffer.from(await object.Body.transformToByteArray());
  const target = path.resolve(backupDir, 'minio', bucket, ...key.split('/'));
  assert(target.startsWith(path.resolve(backupDir) + path.sep), 'Unsafe MinIO object backup path');
  fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, bytes);
  return bytes.length;
}

async function apply() {
  const safety = assertSafety({ destructive: true });
  const connection = await dbConnect();
  try {
    const db = connection.db; const actors = await canonicalState(db); const borrower = actors[0]; const investor = actors[1];
    console.log(`TARGET MONGO: ${new URL(env.MONGODB_URI).host}/${env.MONGODB_DB_NAME}`);
    console.log(`TARGET FINERACT: ${env.FINERACT_BASE_URL} tenant=${env.FINERACT_TENANT_ID}`);
    console.log(`BORROWER TO KEEP: ${borrower.user.email} (${normalizePhone(borrower.user.phoneNumber)})`);
    console.log(`INVESTOR TO KEEP: ${investor.user.email} (${normalizePhone(investor.user.phoneNumber)})`);
    const allLoans = await db.collection('loans').find({}).toArray();
    const loanIds = allLoans.map(x => x.id);
    const canonicalUserIds = new Set(actors.map(x => x.user.id));
    const canonicalClientIds = new Set(actors.map(x => String(x.mapping.clientId)));
    for (const loan of allLoans) {
      assert(canonicalUserIds.has(loan.borrowerId), `Loan is not owned by a canonical local user: ${loan.id}`);
    }
    const allProviderLoans = await providerLoans();
    const listedLoans = [];
    for (const listed of allProviderLoans) {
      const detail = await provider(`/loans/${listed.id}`);
      if (canonicalClientIds.has(String(detail.clientId))) listedLoans.push(detail);
    }
    const providerIds = new Set(listedLoans.map(x => Number(x.id)));
    for (const loan of allLoans) {
      assert(providerIds.has(Number(loan.fineractLoanId)), `Missing exact provider loan for Mongo record ${loan.id}`);
      const core = listedLoans.find(x => Number(x.id) === Number(loan.fineractLoanId));
      assert(canonicalClientIds.has(String(core.clientId)), `Fineract client ownership mismatch for Mongo record ${loan.id}`);
    }
    assert.equal(listedLoans.length, allLoans.length, 'Mongo/Fineract test-loan counts do not match');

    const beforeCounts = await counts(db);
    const configBefore = hash(await db.collection('system_settings').find({}).sort({ _id: 1 }).toArray());
    const indexesBefore = await snapshotIndexes(db);
    const authHashes = {};
    let borrowerCapacity = null;
    for (const actor of actors) {
      authHashes[actor.user.email] = hash({ user: actor.user, otp: await db.collection('smart_otp_credentials').findOne({ userId: actor.user.id }) });
    }
    const report = { safety, startedAt: new Date().toISOString(), before: beforeCounts, targetBalanceVnd: targetBalance,
      targetLoans: allLoans.map(x => ({ mongoId: x.id, referenceCode: x.referenceCode, fineractLoanId: x.fineractLoanId })) };
    const custodyBefore = env.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID
      ? await provider(`/savingsaccounts/${env.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID}`).then(x => ({ id: x.id, status: x.status?.value, balance: Number(x.summary?.availableBalance) })) : null;
    const revenueBefore = env.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID
      ? await provider(`/savingsaccounts/${env.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID}`).then(x => ({ id: x.id, status: x.status?.value, balance: Number(x.summary?.availableBalance) })) : null;

    // Refuse to race background loan workers and never stop/start a server automatically.
    if (await isPortListening(3000)) {
      console.error('PORT 3000 IS OCCUPIED. Inspect it with: Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess');
      console.error('After confirming the PID belongs to the local backend, stop it manually with: Stop-Process -Id <PID>');
      throw new Error('Reset aborted; no backend process was stopped.');
    }

    const backupRoot = path.resolve(backendDir, '.local-reset-backups');
    const backupDir = path.join(backupRoot, new Date().toISOString().replace(/[:.]/g, '-'));
    assert(backupDir.startsWith(backupRoot + path.sep)); fs.mkdirSync(backupDir, { recursive: true });
    const collectionNames = [...new Set([...businessCollections, 'notifications', 'audit_logs', 'borrower_credit_exposures', 'auto_invest_configs'])];
    for (const name of collectionNames) {
      if ((await db.listCollections({ name }).toArray()).length) {
        const rows = await db.collection(name).find({}).toArray();
        fs.writeFileSync(path.join(backupDir, `mongo-${name}.json`), mongoose.mongo.BSON.EJSON.stringify(rows));
      }
    }
    const providerSnapshots = [];
    for (const loan of listedLoans) providerSnapshots.push(await provider(`/loans/${loan.id}?associations=all`));
    fs.writeFileSync(path.join(backupDir, 'fineract-test-loans.json'), JSON.stringify(providerSnapshots, null, 2));
    const storageKeys = [];
    for (const contract of await db.collection('contracts').find({ loanId: { $in: loanIds } }).toArray()) {
      for (const key of [contract.documentObjectKey, contract.signatureObjectKey]) {
        if (key) {
          assert(typeof key === 'string' && key.length <= 1024 && !key.includes('\0'), `Invalid contract object key for target loan ${contract.loanId}`);
          storageKeys.push({ bucket: env.MINIO_CONTRACT_BUCKET || 'loan-contract-private', key });
        }
      }
    }
    for (const document of await db.collection('loan_supporting_documents').find({ loanId: { $in: loanIds } }).toArray()) {
      for (const key of [document.objectKey, document.storageKey, document.documentObjectKey]) {
        if (key) {
          assert(typeof key === 'string' && key.length <= 1024 && !key.includes('\0'), `Invalid support-document object key for target loan ${document.loanId}`);
          storageKeys.push({ bucket: env.MINIO_LOAN_DOCUMENT_BUCKET || 'loan-document-private', key });
        }
      }
    }
    report.backupDirectory = backupDir; report.storageKeys = [...new Map(storageKeys.map(x => [`${x.bucket}/${x.key}`, x])).values()];
    let s3 = null;
    if (storageKeys.length) {
      const { S3Client, DeleteObjectsCommand } = require('@aws-sdk/client-s3');
      s3 = new S3Client({ endpoint: env.MINIO_ENDPOINT, region: 'us-east-1', forcePathStyle: true,
        credentials: { accessKeyId: env.MINIO_ACCESS_KEY, secretAccessKey: env.MINIO_SECRET_KEY } });
      for (const item of report.storageKeys) item.backedUpBytes = await saveObjectBackup(s3, item.bucket, item.key, backupDir);
    }

    // Standalone provider cleanup; this entry point never invokes the testcase seeder.
    let cleanupRuntime = null;
    try {
      if (listedLoans.length) cleanupRuntime = await createFinancialMovementService();
      for (const listed of listedLoans) {
        const core = await provider(`/loans/${listed.id}?associations=all`);
        assert.equal(String(core.id), String(listed.id));
        assert.equal(core.externalId, listed.externalId, 'Fineract loan identity changed after preflight');
        await deleteOwnedFineractLoan(core, {
          provider: (pathname, method, body) => providerMethod(pathname, method, body),
          fallbackDelete: loan => deleteExactLocalArrearsRow(loan, { state: {}, persist: () => {}, reportPath }),
        });
      }
      if (listedLoans.length) await reverseLoanMovements(db, loanIds, cleanupRuntime.service);
      if (loanIds.length) await db.collection('loans').deleteMany({ id: { $in: loanIds } });
    } finally {
      if (cleanupRuntime) await cleanupRuntime.app.close();
    }

    if (s3) {
      const { DeleteObjectsCommand } = require('@aws-sdk/client-s3');
      const byBucket = new Map(); for (const item of report.storageKeys) byBucket.set(item.bucket, [...(byBucket.get(item.bucket) || []), { Key: item.key }]);
      for (const [bucket, objects] of byBucket) {
        const result = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects, Quiet: false } }));
        assert(!result.Errors?.length, `MinIO exact-key deletion failed for ${bucket}`);
      }
      await s3.destroy();
    }

    // Remove only residual records still keyed to the exact loans audited above.
    for (const name of businessCollections) {
      if (name === 'loans' || !(await db.listCollections({ name }).toArray()).length) continue;
      await db.collection(name).deleteMany({ loanId: { $in: loanIds } });
    }
    if ((await db.listCollections({ name: 'notifications' }).toArray()).length) {
      await db.collection('notifications').deleteMany({ $or: [{ 'data.loanId': { $in: loanIds } }, { loanId: { $in: loanIds } }] });
    }
    if ((await db.listCollections({ name: 'audit_logs' }).toArray()).length) {
      await db.collection('audit_logs').deleteMany({ $or: [{ targetId: { $in: loanIds } }, { 'metadata.loanId': { $in: loanIds } }] });
    }
    if ((await db.listCollections({ name: 'loan_applications' }).toArray()).length) {
      const keptUserIds = actors.map(actor => actor.user.id);
      await db.collection('loan_applications').deleteMany({ $or: [{ borrowerId: { $in: keptUserIds } }, { userId: { $in: keptUserIds } }] });
    }
    if ((await db.listCollections({ name: 'loan_application_drafts' }).toArray()).length) {
      const keptUserIds = actors.map(actor => actor.user.id);
      await db.collection('loan_application_drafts').deleteMany({ $or: [{ borrowerId: { $in: keptUserIds } }, { userId: { $in: keptUserIds } }] });
    }
    await db.collection('borrower_credit_exposures').updateMany({ borrowerId: borrower.user.id }, { $set: { reservations: [] } });
    await db.collection('auto_invest_configs').updateMany({ investorId: investor.user.id }, { $set: {
      status: 'CANCELLED', activePrincipal: mongoose.Types.Decimal128.fromString('0'), reservedAmount: mongoose.Types.Decimal128.fromString('0'),
      eligibleAmount: mongoose.Types.Decimal128.fromString('0'), lastMatchedAt: null, transferExposureAppliedKeys: [],
      earlySettlementAppliedKeys: [], appliedTopUpTransactionIds: [],
    } });

    // Restore the clean local demo score used by the project reset fixture.
    const limits = await db.collection('system_settings').findOne({ section: 'credit-score-limits' });
    const bands = limits?.value?.bands || require('../dist/src/modules/credit-score/policies/credit-score.policy.js').P2P_CREDIT_BANDS;
    const highest = [...bands].sort((a, b) => Number(b.maxLoanAmount) - Number(a.maxLoanAmount))[0];
    const demoScore = 650 >= highest.minimumScore && 650 <= highest.maximumScore ? 650 : highest.minimumScore;
    await db.collection('borrower_profiles').updateOne({ userId: borrower.user.id }, { $set: {
      creditScore: demoScore, creditScoreUpdatedAt: new Date(), debtGroup: 1, hasPriorDefault: false,
    } });

    report.balanceAdjustments = [];
    for (const actor of actors) {
      const accountId = String(actor.savings.fineractSavingsAccountId);
      let account = await provider(`/savingsaccounts/${accountId}`);
      assert.equal(account.status?.value?.toLowerCase(), 'active', `Fineract savings account ${accountId} is not active`);
      assert.equal(String(account.clientId), String(actor.mapping.clientId), `Client/savings mapping mismatch for ${actor.email}`);
      const current = Number(account.summary?.availableBalance); const delta = targetBalance - current;
      let transaction = null;
      if (delta !== 0) {
        if (delta < 0) assert(current >= -delta, `Insufficient available balance to converge ${actor.email}`);
        const command = delta > 0 ? 'deposit' : 'withdrawal';
        transaction = await provider(`/savingsaccounts/${accountId}/transactions?command=${command}`, {
          dateFormat: 'yyyy-MM-dd', locale: 'en', transactionDate: new Date().toISOString().slice(0, 10),
          transactionAmount: Math.abs(delta), paymentTypeId: 1, note: 'LOCAL_TEST_DATA_RESET: converge canonical savings balance',
          checkNumber: `LOCAL_RESET_${actor.role}_${new Date().toISOString().slice(0, 10)}`,
        });
        account = await provider(`/savingsaccounts/${accountId}`);
      }
      assert.equal(Number(account.summary?.availableBalance), targetBalance, `Savings balance did not converge for ${actor.email}`);
      report.balanceAdjustments.push({ email: actor.email, savingsAccountId: accountId, before: current, delta, transactionId: transaction?.resourceId ?? null, after: Number(account.summary.availableBalance) });
    }

    report.after = await counts(db);
    for (const name of ['loans', 'investments', 'contracts', 'payments', 'financial_movements', 'overdue_ledger', 'investor_exit_requests', 'investment_transfers', 'investor_acceptances', 'refund_batches', 'refund_items', 'platform_fee_transactions', 'credit_score_history']) {
      assert.equal(report.after[name] || 0, 0, `Residual Mongo business data in ${name}`);
    }
    assert.equal(report.after.users, 2, 'Canonical user count changed');
    assert.equal(report.after.borrower_profiles, 1); assert.equal(report.after.investor_profiles, 1);
    const remainingProviderLoans = await providerLoans();
    const remainingLoans = remainingProviderLoans.filter(loan => canonicalClientIds.has(String(loan.clientId)));
    assert.equal(remainingLoans.length, 0, 'Fineract loans for canonical users remain after reset');
    const systemSettingHashAfter = hash(await db.collection('system_settings').find({}).sort({ _id: 1 }).toArray());
    assert.equal(systemSettingHashAfter, configBefore, 'System settings changed during reset');
    assert.deepEqual(await snapshotIndexes(db), indexesBefore, 'Mongo indexes changed during reset');
    for (const actor of actors) {
      const currentUser = await db.collection('users').findOne({ email: actor.user.email });
      const otp = await db.collection('smart_otp_credentials').findOne({ userId: actor.user.id });
      assert.equal(hash({ user: currentUser, otp }), authHashes[actor.user.email], `Credentials changed for ${actor.email}`);
    }
    report.capacity = { cleanDemoScore: demoScore, debtGroup: 1, hasPriorDefault: false,
      activeLoans: 0, usedExposure: 0, reservedExposure: 0, reservationCount: 0 };
    const custodyAfter = env.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID
      ? await provider(`/savingsaccounts/${env.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID}`).then(x => ({ id: x.id, status: x.status?.value, balance: Number(x.summary?.availableBalance) })) : null;
    const revenueAfter = env.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID
      ? await provider(`/savingsaccounts/${env.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID}`).then(x => ({ id: x.id, status: x.status?.value, balance: Number(x.summary?.availableBalance) })) : null;
    report.providerAfter = { loanCount: remainingLoans.length, canonicalSavings: report.balanceAdjustments,
      custodySavings: { before: custodyBefore, after: custodyAfter }, platformRevenueSavings: { before: revenueBefore, after: revenueAfter } };
    const storedPolicy = await db.collection('system_settings').findOne({ section: 'early-settlement-policy' });
    const effectivePolicy = storedPolicy?.value || require('../dist/src/modules/loan/early-settlement.policy.js').DEFAULT_EARLY_SETTLEMENT_POLICY;
    report.policy = { source: storedPolicy ? 'Mongo system_settings' : 'SOURCE-CODE DEFAULT', ...effectivePolicy };
    report.completedByScopedReset = true; report.finishedAt = new Date().toISOString();
    const previous = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : null;
    const resetCountsAreEmpty = ['loans', 'investments', 'contracts', 'payments', 'financial_movements', 'overdue_ledger']
      .every(name => Number(report.before[name] || 0) === 0);
    if (previous?.completedByScopedReset && resetCountsAreEmpty && report.balanceAdjustments.every(x => x.delta === 0)) {
      const rerun = { at: report.finishedAt, before: report.before, after: report.after,
        balances: report.balanceAdjustments.map(x => ({ email: x.email, before: x.before, delta: x.delta, after: x.after })) };
      previous.idempotency ??= []; previous.idempotency.push(rerun); previous.lastVerifiedAt = report.finishedAt;
      fs.writeFileSync(reportPath, JSON.stringify(previous, null, 2) + '\n');
      console.log(JSON.stringify({ idempotency: 'PASS', rerun }, null, 2));
    } else {
      const previousReport = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : {};
      if (previousReport.rawFallbackRowsBeforeDelete?.length) report.rawFallbackRowsBeforeDelete = previousReport.rawFallbackRowsBeforeDelete;
      fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
      console.log(JSON.stringify({ result: 'RESET COMPLETE', before: report.before, after: report.after, balances: report.balanceAdjustments, custody: report.providerAfter.custodySavings }, null, 2));
    }
  } finally { await connection.close(); }
}

apply().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
