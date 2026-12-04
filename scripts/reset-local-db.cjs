const { join } = require('node:path');
const { readFileSync } = require('node:fs');

const backendDir = join(__dirname, '..', 'backend');
const dotenv = require(join(backendDir, 'node_modules', 'dotenv'));
const { MongoClient } = require(join(backendDir, 'node_modules', 'mongoose')).mongo;
const databaseName = 'p2p_lending';

function renderProgress(done, total, currentName, deletedSoFar, width = 24) {
  const safeTotal = Math.max(1, total);
  const clamped = Math.min(safeTotal, Math.max(0, done));
  const ratio = clamped / safeTotal;
  const filled = Math.round(ratio * width);
  const pct = String(Math.round(ratio * 100)).padStart(3, ' ');
  const label = clamped === safeTotal ? 'done' : currentName;
  const line = `Reset DB: [${'█'.repeat(filled)}${'░'.repeat(width - filled)}] ${pct}% (${clamped}/${safeTotal}) · ${deletedSoFar} docs · ${label}`;
  if (process.stdout.isTTY) {
    process.stdout.write(`\r${line.padEnd(88, ' ')}${clamped === safeTotal ? '\n' : ''}`);
  } else if (clamped === 0 || clamped === safeTotal || clamped % 10 === 0) {
    console.log(line);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.length === 1 && args[0] === '--confirm=p2p_lending';
  if (!apply && args.length !== 0 && !(args.length === 1 && args[0] === '--dry-run')) {
    throw new Error('Usage: node scripts/reset-local-db.cjs [--dry-run|--confirm=p2p_lending]');
  }

  const config = dotenv.parse(readFileSync(join(backendDir, '.env')));
  const { NODE_ENV, MONGODB_URI, MONGODB_DB_NAME } = config;
  if (NODE_ENV === 'production' || MONGODB_DB_NAME !== databaseName ||
      !/^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i.test(MONGODB_URI ?? '')) {
    throw new Error('Expected backend/.env to point to the local p2p_lending database.');
  }

  const client = new MongoClient(MONGODB_URI, { directConnection: true, serverSelectionTimeoutMS: 5000 });
  try {
    const database = client.db(databaseName);
    const collections = await database.listCollections({ type: 'collection' }, { nameOnly: true }).toArray();
    const adminFilter = { email: config.STAFF_ADMIN_EMAIL?.trim().toLowerCase() || 'admin@p2p.local', role: 'ADMIN', status: 'ACTIVE', passwordHash: { $type: 'string', $ne: '' } };
    const staff = database.collection('staff_users');
    if (!apply) {
      console.log(`Dry run: ${databaseName} has ${collections.length} collections. Admin present: ${Boolean(await staff.findOne(adminFilter, { projection: { _id: 1 } }))}.`);
      return;
    }
    const targets = collections
      .map((c) => c.name)
      .filter((name) => !name.startsWith('system.') && name !== 'roles' && name !== 'staff_role_policies');
    const startedAt = Date.now();
    const deleted = await client.withSession((session) => session.withTransaction(async () => {
      const admin = await staff.findOne(adminFilter, { session, projection: { _id: 1 } });
      if (!admin) throw new Error('Active local admin missing. Run npm --prefix backend run seed:staff-admin first.');

      let count = 0;
      renderProgress(0, targets.length, 'starting', 0);
      for (let i = 0; i < targets.length; i += 1) {
        const name = targets[i];
        const filter = name === 'staff_users' ? { _id: { $ne: admin._id } } : {};
        count += (await database.collection(name).deleteMany(filter, { session })).deletedCount;
        renderProgress(i + 1, targets.length, name, count);
      }
      return count;
    }));
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`Deleted ${deleted} documents across ${targets.length} collections from ${databaseName} in ${elapsedSec}s. Kept the admin and role configuration.`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
