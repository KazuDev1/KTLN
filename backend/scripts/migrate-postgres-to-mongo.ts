import 'dotenv/config';
import { createConnection, Model, Schema } from 'mongoose';
import { Pool } from 'pg';
import { DATABASE_MODELS } from '../src/infrastructure/database/schemas/database.schemas';

interface MigrationOptions {
  batchSize: number;
  collection?: string;
  dryRun: boolean;
  resume: boolean;
  validateOnly: boolean;
}

interface TableSpec {
  collection: string;
  model: string;
  table: string;
}

interface MigrationSummary {
  errors: Array<{ id?: string; message: string; table: string }>;
  processed: Record<string, number>;
  sourceCounts: Record<string, number>;
  targetCounts: Record<string, number>;
}

interface GenericDocument {
  id: string;
  [key: string]: unknown;
}

const TABLE_SPECS: TableSpec[] = [
  { collection: 'permissions', model: 'PermissionDefinition', table: 'permissions' },
  { collection: 'roles', model: 'RoleDefinition', table: 'roles' },
  { collection: 'users', model: 'User', table: 'users' },
  { collection: 'refresh_tokens', model: 'RefreshToken', table: 'refresh_tokens' },
  { collection: 'p2p_users', model: 'P2pUser', table: 'p2p_users' },
  { collection: 'borrower_profiles', model: 'BorrowerProfile', table: 'borrower_profiles' },
  { collection: 'investor_profiles', model: 'InvestorProfile', table: 'investor_profiles' },
  { collection: 'loans', model: 'Loan', table: 'loans' },
  { collection: 'investments', model: 'Investment', table: 'investments' },
  { collection: 'contracts', model: 'Contract', table: 'contracts' },
  { collection: 'payments', model: 'Payment', table: 'payments' },
  { collection: 'notifications', model: 'Notification', table: 'notifications' },
  { collection: 'registration_jobs', model: 'RegistrationJob', table: 'registration_jobs' },
  {
    collection: 'p2p_development_credentials',
    model: 'P2pDevelopmentCredential',
    table: 'p2p_development_credentials',
  },
  { collection: 'p2p_refresh_tokens', model: 'P2pRefreshToken', table: 'p2p_refresh_tokens' },
  { collection: 'ekyc_profiles', model: 'EkycProfile', table: 'ekyc_profiles' },
  { collection: 'ekyc_sessions', model: 'EkycSession', table: 'ekyc_sessions' },
  { collection: 'ekyc_documents', model: 'EkycDocument', table: 'ekyc_documents' },
  {
    collection: 'ekyc_webhook_events',
    model: 'EkycWebhookEvent',
    table: 'ekyc_webhook_events',
  },
  { collection: 'audit_logs', model: 'AuditLog', table: 'audit_logs' },
];

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function parseOptions(argv: string[]): MigrationOptions {
  const batchArgument = argv.find((item) => item.startsWith('--batch-size='));
  const collectionArgument = argv.find((item) =>
    item.startsWith('--collection='),
  );
  const batchSize = Number(batchArgument?.split('=')[1] ?? 500);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 10_000) {
    throw new Error('--batch-size must be an integer from 1 to 10000');
  }
  return {
    batchSize,
    collection: collectionArgument?.split('=')[1],
    dryRun: argv.includes('--dry-run'),
    resume: argv.includes('--resume'),
    validateOnly: argv.includes('--validate-only'),
  };
}

function camelCase(value: string): string {
  return value.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function transformRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [camelCase(key), value]),
  );
}

async function tableExists(pool: Pool, table: string): Promise<boolean> {
  const result = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = $1
     ) AS "exists"`,
    [table],
  );
  return result.rows[0]?.exists ?? false;
}

async function sourceCount(pool: Pool, table: string): Promise<number> {
  const result = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS "count" FROM "${table}"`,
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function migrateTable(
  pool: Pool,
  model: Model<GenericDocument>,
  spec: TableSpec,
  options: MigrationOptions,
  summary: MigrationSummary,
): Promise<void> {
  const count = await sourceCount(pool, spec.table);
  summary.sourceCounts[spec.collection] = count;
  if (options.validateOnly) return;

  for (let offset = 0; offset < count; offset += options.batchSize) {
    const result = await pool.query<Record<string, unknown>>(
      `SELECT * FROM "${spec.table}" ORDER BY "id" LIMIT $1 OFFSET $2`,
      [options.batchSize, offset],
    );
    for (const row of result.rows) {
      const document = transformRow(row);
      const id = typeof document.id === 'string' ? document.id : undefined;
      try {
        if (!options.dryRun) {
          await model.updateOne(
            { id },
            { $set: document },
            { runValidators: true, upsert: true },
          );
          if (id) {
            await model.db.collection('legacy_id_mappings').updateOne(
              { entityType: spec.collection, legacyPostgresId: id },
              {
                $set: {
                  entityType: spec.collection,
                  legacyPostgresId: id,
                  migratedAt: new Date(),
                },
              },
              { upsert: true },
            );
          }
        }
        summary.processed[spec.collection] =
          (summary.processed[spec.collection] ?? 0) + 1;
      } catch (error) {
        summary.errors.push({
          id,
          message: error instanceof Error ? error.message : 'Unknown error',
          table: spec.table,
        });
      }
    }
    console.info(
      `${spec.table}: ${Math.min(offset + result.rows.length, count)}/${count}`,
    );
  }
}

async function applyEmbeddedAuthorization(
  pool: Pool,
  models: Map<string, Model<GenericDocument>>,
  dryRun: boolean,
): Promise<void> {
  if (await tableExists(pool, 'role_permissions')) {
    const result = await pool.query<{
      code: string;
      permission_codes: string[];
    }>(
      `SELECT r.code, COALESCE(array_agg(p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permission_codes
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       GROUP BY r.code`,
    );
    if (!dryRun) {
      await Promise.all(
        result.rows.map((row) =>
          models
            .get('RoleDefinition')
            ?.updateOne(
              { code: row.code },
              { $set: { permissions: row.permission_codes } },
            ),
        ),
      );
    }
  }

  if (
    (await tableExists(pool, 'user_roles')) &&
    (await tableExists(pool, 'user_permissions'))
  ) {
    const result = await pool.query<{
      id: string;
      permission_codes: string[];
      role_codes: string[];
    }>(
      `SELECT u.id,
        COALESCE(array_agg(DISTINCT r.code) FILTER (WHERE r.code IS NOT NULL), '{}') AS role_codes,
        COALESCE(array_agg(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permission_codes
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       LEFT JOIN user_permissions up ON up.user_id = u.id
       LEFT JOIN permissions p ON p.id = up.permission_id
       GROUP BY u.id`,
    );
    if (!dryRun) {
      await Promise.all(
        result.rows.map((row) =>
          models.get('User')?.updateOne(
            { id: row.id },
            {
              $set: {
                permissions: row.permission_codes,
                roles: row.role_codes,
              },
            },
          ),
        ),
      );
    }
  }

  if (await tableExists(pool, 'p2p_user_roles')) {
    const result = await pool.query<{ id: string; roles: string[] }>(
      `SELECT u.id,
        COALESCE(array_agg(r.role) FILTER (WHERE r.role IS NOT NULL), '{}') AS roles
       FROM p2p_users u
       LEFT JOIN p2p_user_roles r ON r.user_id = u.id
       GROUP BY u.id`,
    );
    if (!dryRun) {
      await Promise.all(
        result.rows.map((row) =>
          models
            .get('P2pUser')
            ?.updateOne({ id: row.id }, { $set: { roles: row.roles } }),
        ),
      );
    }
  }
}

async function validateMigration(
  pool: Pool,
  models: Map<string, Model<GenericDocument>>,
  specs: TableSpec[],
  summary: MigrationSummary,
): Promise<void> {
  for (const spec of specs) {
    summary.sourceCounts[spec.collection] =
      summary.sourceCounts[spec.collection] ??
      (await sourceCount(pool, spec.table));
    summary.targetCounts[spec.collection] =
      (await models.get(spec.model)?.countDocuments()) ?? 0;
  }
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const postgres = new Pool({
    connectionString: requiredEnv('POSTGRES_MIGRATION_URL'),
  });
  const mongo = await createConnection(requiredEnv('MONGODB_URI'), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  const schemaByName = new Map<string, Schema>(
    DATABASE_MODELS.map((definition) => [
      definition.name,
      definition.schema as Schema,
    ]),
  );
  const models = new Map<string, Model<GenericDocument>>();
  for (const spec of TABLE_SPECS) {
    const schema = schemaByName.get(spec.model);
    if (!schema) throw new Error(`Missing MongoDB schema ${spec.model}`);
    models.set(
      spec.model,
      mongo.model<GenericDocument>(
        spec.model,
        schema as Schema<GenericDocument>,
      ),
    );
  }

  const summary: MigrationSummary = {
    errors: [],
    processed: {},
    sourceCounts: {},
    targetCounts: {},
  };
  try {
    const selected = options.collection
      ? TABLE_SPECS.filter(
          (spec) =>
            spec.collection === options.collection ||
            spec.table === options.collection,
        )
      : TABLE_SPECS;
    if (selected.length === 0) {
      throw new Error(`Unknown collection: ${options.collection}`);
    }
    const existing: TableSpec[] = [];
    for (const spec of selected) {
      if (await tableExists(postgres, spec.table)) existing.push(spec);
      else console.warn(`${spec.table}: source table does not exist; skipped`);
    }
    if (!options.validateOnly) {
      for (const spec of existing) {
        const model = models.get(spec.model);
        if (!model) throw new Error(`Missing model ${spec.model}`);
        await migrateTable(postgres, model, spec, options, summary);
      }
      await applyEmbeddedAuthorization(postgres, models, options.dryRun);
    }
    await validateMigration(postgres, models, existing, summary);
    console.info(
      JSON.stringify(
        {
          dryRun: options.dryRun,
          errors: summary.errors,
          processed: summary.processed,
          resume: options.resume,
          sourceCounts: summary.sourceCounts,
          targetCounts: summary.targetCounts,
        },
        null,
        2,
      ),
    );
    if (summary.errors.length > 0) process.exitCode = 1;
  } finally {
    await Promise.all([postgres.end(), mongo.close()]);
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Migration failed');
  process.exitCode = 1;
});
