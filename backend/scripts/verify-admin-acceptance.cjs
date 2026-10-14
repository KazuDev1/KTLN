// Read-only diagnostics: no credentials or document contents in the report.
const { config } = require('dotenv');
const { mongo: { MongoClient } } = require('mongoose');
const { createHash } = require('node:crypto');
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
config({ path: resolve(__dirname, '../.env'), quiet: true });
async function main() {
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db(process.env.MONGODB_DB_NAME || 'p2p_lending');
    const collections = {};
    for (const item of await db.listCollections({}, { nameOnly: true }).toArray()) {
      const collection = db.collection(item.name);
      const digest = createHash('sha256');
      let count = 0;
      for await (const document of collection.find({}).sort({ _id: 1 })) {
        digest.update(JSON.stringify(document));
        count++;
      }
      collections[item.name] = { count, sha256: digest.digest('hex') };
    }
    const staffCollection = db.collection('staff_users');
    const staff = { activeAdmin: await staffCollection.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }), activeEmployee: await staffCollection.countDocuments({ role: 'EMPLOYEE', status: 'ACTIVE' }) };
    let fineract = { status: 'UNAVAILABLE' };
    if (process.env.FINERACT_BASE_URL && process.env.FINERACT_USERNAME && process.env.FINERACT_PASSWORD) {
      try {
        const response = await fetch(`${process.env.FINERACT_BASE_URL.replace(/\/$/, '')}/loanproducts`, { signal: AbortSignal.timeout(5000), headers: { Authorization: `Basic ${Buffer.from(`${process.env.FINERACT_USERNAME}:${process.env.FINERACT_PASSWORD}`).toString('base64')}`, 'Fineract-Platform-TenantId': process.env.FINERACT_TENANT_ID || 'default' } });
        fineract = { status: response.ok ? 'PASS' : 'FAIL', httpStatus: response.status };
        await response.body?.cancel();
      } catch (error) { fineract = { status: 'FAIL', reason: error.cause?.code || error.name }; }
    }
    const report = { observedAt: new Date().toISOString(), mongo: 'PASS', database: db.databaseName, collections, staff, fineract, blockchainConfigured: process.env.BLOCKCHAIN_ENABLED === 'true' && !!process.env.BLOCKCHAIN_GATEWAY_URL, staffCredentialPairConfigured: !!process.env.STAFF_ADMIN_EMAIL && !!process.env.STAFF_ADMIN_PASSWORD, writesPerformed: false };
    const label = process.argv[2] || 'before';
    if (!['before', 'after'].includes(label)) throw new Error('Invalid report label');
    writeFileSync(resolve(__dirname, `../../docs/admin-acceptance/environment-${label}.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ mongo: report.mongo, database: report.database, collectionCount: Object.keys(collections).length, fineract, blockchainConfigured: report.blockchainConfigured, staffCredentialPairConfigured: report.staffCredentialPairConfigured, writesPerformed: false }));
  } finally { await client.close(); }
}
main().catch(() => { console.error('ADMIN_ACCEPTANCE_DIAGNOSTICS_FAILED'); process.exitCode = 1; });
