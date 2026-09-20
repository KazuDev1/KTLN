import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';

export const LOCAL_DATABASE_RESET_CONFIRMATION = 'RESET LOCAL DATABASE';

const APPLICATION_COLLECTIONS = [
  'users',
  'refresh_tokens',
  'user_devices',
  'borrower_profiles',
  'investor_profiles',
  'registration_jobs',
  'development_credentials',
  'smart_otp_credentials',
  'password_reset_otps',
  'ekyc_profiles',
  'ekyc_sessions',
  'ekyc_documents',
  'ekyc_webhook_events',
  'loans',
  'loan_supporting_documents',
  'investments',
  'investor_acceptances',
  'payments',
  'contracts',
  'smart_ca_signing_transactions',
  'financial_movements',
  'notifications',
  'fineract_clients',
  'savings_accounts',
  'audit_logs',
] as const;

const LOCAL_MONGODB_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  'host.docker.internal',
]);

@Injectable()
export class DatabaseMaintenanceService {
  private readonly logger = new Logger(DatabaseMaintenanceService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
  ) {}

  async resetLocalDatabase(confirmation: string, staffId: string) {
    this.assertResetIsAvailable();

    if (confirmation !== LOCAL_DATABASE_RESET_CONFIRMATION) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `Type ${LOCAL_DATABASE_RESET_CONFIRMATION} to confirm this action`,
      });
    }

    const database = this.connection.db;
    if (!database) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
        message: 'MongoDB database connection is unavailable',
      });
    }

    const existingCollections = new Set(
      (
        await database.listCollections({}, { nameOnly: true }).toArray()
      ).map((collection) => collection.name),
    );
    const deletedDocuments: Record<string, number> = {};
    let totalDeleted = 0;

    for (const collectionName of APPLICATION_COLLECTIONS) {
      if (!existingCollections.has(collectionName)) {
        deletedDocuments[collectionName] = 0;
        continue;
      }
      const result = await database
        .collection(collectionName)
        .deleteMany({});
      deletedDocuments[collectionName] = result.deletedCount;
      totalDeleted += result.deletedCount;
    }

    await this.auditLogs.create({
      action: 'LOCAL_DATABASE_RESET',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: 'local-database',
      targetType: 'DATABASE',
      metadata: {
        deletedDocuments,
        environment: this.config.get<string>('app.environment') ?? 'development',
        totalDeleted,
      },
    });

    this.logger.warn(
      `Local database reset by staff ${staffId}; deleted ${totalDeleted} documents`,
    );

    return {
      database: this.config.get<string>('database.dbName') ?? 'p2p_lending',
      deletedDocuments,
      totalDeleted,
    };
  }

  private assertResetIsAvailable(): void {
    const environment = this.config.get<string>('app.environment');
    const enabled = this.config.get<boolean>('app.allowAdminDatabaseReset');
    if (environment === 'production' || enabled !== true) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
        message: 'Local database reset is disabled in this environment',
      });
    }

    const uri = this.config.get<string>('database.uri');
    if (!uri) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
        message: 'MongoDB URI is not configured',
      });
    }

    let hostname: string;
    try {
      hostname = new URL(uri).hostname.toLowerCase();
    } catch {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
        message: 'Database reset requires a local MongoDB connection',
      });
    }

    if (!LOCAL_MONGODB_HOSTS.has(hostname)) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
        message: 'Database reset requires a local MongoDB connection',
      });
    }
  }
}
