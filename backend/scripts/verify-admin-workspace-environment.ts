import 'reflect-metadata';
import { createConnection } from 'mongoose';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadBackendEnvironment } from './lib/load-backend-env';

async function main() {
  loadBackendEnvironment();
  const connection = await createConnection(process.env.MONGODB_URI!, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 5000,
  }).asPromise();
  try {
    const db = connection.db!;
    await db.command({ ping: 1 });
    const collections = await db
      .listCollections({}, { nameOnly: true })
      .toArray();
    const workspace: Record<string, unknown>[] = [];
    for (const name of [
      'admin_support_requests',
      'admin_document_drafts',
      'admin_notification_reads',
    ]) {
      const exists = collections.some((c) => c.name === name);
      workspace.push({
        name,
        exists,
        count: exists ? await db.collection(name).countDocuments() : 0,
        indexes: exists
          ? (await db.collection(name).indexes()).map((i) => ({
              name: i.name,
              key: i.key,
              unique: !!i.unique,
            }))
          : [],
      });
    }
    const staff = {
      activeAdmins: await db
        .collection('staff_users')
        .countDocuments({ role: 'ADMIN', status: 'ACTIVE' }),
      activeEmployees: await db
        .collection('staff_users')
        .countDocuments({ role: 'EMPLOYEE', status: 'ACTIVE' }),
      authentication:
        'BLOCKED: no verified real staff browser session; stored password hashes cannot be used as login credentials',
    };
    const fineract: Record<string, unknown> = {
      provider: process.env.FINERACT_PROVIDER,
      authMode: process.env.FINERACT_AUTH_MODE ?? 'basic',
      status: 'UNAVAILABLE',
    };
    if (process.env.FINERACT_BASE_URL) {
      const url = new URL(process.env.FINERACT_BASE_URL);
      fineract.endpoint = `${url.origin}${url.pathname}`;
      if (
        fineract.authMode === 'basic' &&
        process.env.FINERACT_USERNAME &&
        process.env.FINERACT_PASSWORD &&
        process.env.FINERACT_TENANT_ID
      ) {
        try {
          const response = await fetch(
            `${url.origin}${url.pathname.replace(/\/$/, '')}/loanproducts`,
            {
              signal: AbortSignal.timeout(5000),
              headers: {
                Authorization: `Basic ${Buffer.from(`${process.env.FINERACT_USERNAME}:${process.env.FINERACT_PASSWORD}`).toString('base64')}`,
                'Fineract-Platform-TenantId': process.env.FINERACT_TENANT_ID,
              },
            },
          );
          fineract.httpStatus = response.status;
          fineract.status = response.ok ? 'PASS' : 'FAIL';
          await response.body?.cancel(); // Do not log provider payload or credentials.
        } catch (error) {
          fineract.status = 'FAIL';
          const cause = error as { cause?: { code?: string }; name?: string };
          fineract.reason =
            cause.cause?.code ?? cause.name ?? 'CONNECTIVITY_FAILURE';
        }
      } else fineract.reason = 'BASIC_READ_CONFIGURATION_UNAVAILABLE';
    }
    const report = {
      observedAt: new Date().toISOString(),
      database: db.databaseName,
      mongo: 'PASS',
      staff,
      fineract,
      workspace,
      writesPerformed: false,
    };
    writeFileSync(
      resolve(process.cwd(), '../docs/admin-expansion/environment.json'),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report));
  } finally {
    await connection.close();
  }
}
void main().catch(() => {
  console.error('ADMIN_WORKSPACE_DIAGNOSTICS_FAILED');
  process.exitCode = 1;
});
