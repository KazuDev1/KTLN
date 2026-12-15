import { ConfigService } from '@nestjs/config';
import { createConnection } from 'mongoose';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from '@modules/system-settings/schemas/system-setting.schema';
import { TurnstileService } from '@modules/turnstile/turnstile.service';
import { loadBackendEnvironment } from './lib/load-backend-env';

async function main(): Promise<void> {
  loadBackendEnvironment();

  const siteKey = process.env.SEED_TURNSTILE_SITE_KEY?.trim();
  const secretKey = process.env.SEED_TURNSTILE_SECRET_KEY?.trim();
  if (!siteKey && !secretKey) {
    console.info('Turnstile seed skipped because no keys are configured.');
    return;
  }
  if (!siteKey || !secretKey) {
    throw new Error('Configure both Turnstile seed keys in backend/.env.');
  }

  const uri = process.env.MONGODB_URI?.trim();
  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'p2p_lending';
  const localMongo = /^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i;
  if (
    (process.env.NODE_ENV ?? 'development') !== 'development' ||
    !uri ||
    !localMongo.test(uri) ||
    !/^[a-z0-9_]+$/i.test(dbName)
  ) {
    throw new Error('Turnstile seed requires a local development database.');
  }

  const connection = createConnection(uri, {
    dbName,
    serverSelectionTimeoutMS: 10_000,
  });
  try {
    await connection.asPromise();
    const turnstile = new TurnstileService(
      connection.model<SystemSetting>(SystemSetting.name, SystemSettingSchema),
      connection.model<AuditLog>(AuditLog.name, AuditLogSchema),
      new ConfigService(),
    );
    await turnstile.updateConfiguration(
      { enabled: true, siteKey, secretKey },
      'cli-seed',
    );
    console.info('Cloudflare Turnstile configuration restored.');
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Turnstile seed failed.');
  process.exitCode = 1;
});
