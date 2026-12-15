import { createConnection } from 'mongoose';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from '@modules/system-settings/schemas/system-setting.schema';
import { loadBackendEnvironment } from './lib/load-backend-env';

async function main(): Promise<void> {
  loadBackendEnvironment();

  const clearKeys = process.argv.includes('--clear-keys');
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is required');
  }

  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME?.trim() || 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const systemSettings = connection.model<SystemSetting>(
      SystemSetting.name,
      SystemSettingSchema,
    );
    const auditLogs = connection.model<AuditLog>(
      AuditLog.name,
      AuditLogSchema,
    );

    const existing = await systemSettings
      .findOne({ section: 'turnstile' })
      .lean()
      .exec();

    if (!existing) {
      console.info(
        'Cloudflare Turnstile is already disabled (no saved record found in system_settings).',
      );
      return;
    }

    const prevValue =
      existing.value && typeof existing.value === 'object'
        ? (existing.value as Record<string, unknown>)
        : {};

    const nextValue: Record<string, unknown> = {
      ...prevValue,
      enabled: false,
      ...(clearKeys
        ? {
            siteKey: '',
            encryptedSecretKey: '',
            maskedSecretKey: '',
          }
        : {}),
    };

    await systemSettings
      .updateOne(
        { section: 'turnstile' },
        {
          $set: {
            value: nextValue,
            updatedBy: 'cli-recovery',
          },
        },
      )
      .exec();

    await auditLogs.create({
      action: 'SECURITY_TURNSTILE_CLI_DISABLED',
      actorUserId: 'cli-recovery',
      result: 'SUCCESS',
      targetId: 'turnstile',
      targetType: 'SECURITY_SETTINGS',
      metadata: {
        previousEnabled: Boolean(prevValue.enabled),
        clearKeys,
      },
    });

    console.info(
      `Cloudflare Turnstile disabled in database${clearKeys ? ' (Site Key & Secret Key cleared)' : ' (existing keys preserved)'}.`,
    );
    console.info(
      'Wait up to 15 seconds for backend in-memory cache TTL (or restart backend), then refresh /auth/login.',
    );
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
