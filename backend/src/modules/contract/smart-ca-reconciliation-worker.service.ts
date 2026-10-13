import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { ContractService } from './contract.service';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';

@Injectable()
export class SmartCaReconciliationWorkerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SmartCaReconciliationWorkerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly transactions: Model<SmartCaSigningTransaction>,
    private readonly contracts: ContractService,
    private readonly config: ConfigService,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
  ) {}

  onModuleInit() {
    if (this.config.get<string>('integrations.smartCaProvider') !== 'vnpt') return;
    const interval = Math.max(
      5_000,
      Number(this.config.get('integrations.smartCaPollingIntervalMs')) || 5_000,
    );
    this.timer = setInterval(() => void this.tick(), interval);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const now = new Date();
      const candidates = await this.transactions
        .find({
          provider: 'VNPT_SMART_CA',
          $and: [
            {
              $or: [
                {
                  expiresAt: { $gt: now },
                  status: 'PENDING_USER_CONFIRMATION',
                },
                {
                  reconciliationStatus: 'REQUIRED',
                  signedDocumentObjectKey: null,
                  status: 'SIGNED',
                },
              ],
            },
            {
              $or: [
                { lastPolledAt: null },
                { lastPolledAt: { $lte: new Date(now.getTime() - 5_000) } },
              ],
            },
          ],
        })
        .sort({ lastPolledAt: 1, createdAt: 1 })
        .limit(20)
        .exec();
      for (const transaction of candidates) {
        const backoffMs = Math.min(
          60_000,
          5_000 * 2 ** Math.min(transaction.pollAttempts ?? 0, 4),
        );
        if (
          transaction.lastPolledAt &&
          transaction.lastPolledAt.getTime() + backoffMs > now.getTime()
        ) {
          continue;
        }
        try {
          await this.contracts.reconcileSmartCaTransaction(
            transaction.borrowerId,
            transaction.loanId,
            transaction.id,
          );
        } catch (error) {
          this.logger.warn(
            `SmartCA reconciliation deferred for transaction ${transaction.id}: ${error instanceof Error ? error.name : 'unknown error'}`,
          );
        }
      }
      const expired = await this.transactions
        .find({
          expiresAt: { $lte: now },
          status: 'PENDING_USER_CONFIRMATION',
        })
        .limit(100)
        .exec();
      for (const transaction of expired) {
        const result = await this.transactions
          .updateOne(
            { id: transaction.id, status: 'PENDING_USER_CONFIRMATION' },
            {
              $set: {
                completedAt: now,
                providerStatusDescription: 'LOCAL_TRANSACTION_TIMEOUT',
                status: 'EXPIRED',
              },
            },
          )
          .exec();
        if (result.modifiedCount !== 1) continue;
        await this.auditLogs.create({
          action: 'SMART_CA_TRANSACTION_EXPIRED',
          actorUserId: transaction.borrowerId,
          correlationId: transaction.loanId,
          metadata: { expirationSource: 'RECONCILIATION_WORKER_TIMEOUT' },
          result: 'FAILURE',
          targetId: transaction.id,
          targetType: 'SMART_CA_TRANSACTION',
        });
      }
    } finally {
      this.running = false;
    }
  }
}
