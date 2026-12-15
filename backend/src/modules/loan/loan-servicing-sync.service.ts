import { recordSync } from '../health/operations';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { acceptanceMode } from '@config/admin-acceptance';
import { LoanService } from './loan.service';
import { DEFAULT_SERVICING_SYNC_INTERVAL_MS } from './loan-servicing-snapshot';

@Injectable()
export class LoanServicingSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LoanServicingSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly loans: LoanService,
    private readonly config: ConfigService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  onModuleInit() {
    if (acceptanceMode() !== 'off') {
      this.logger.warn(
        'Servicing startup/recovery disabled in admin acceptance mode',
      );
      return;
    }
    const configured = Number(
      this.config.get<string>('FINERACT_SERVICING_SYNC_INTERVAL_MS'),
    );
    const interval =
      Number.isSafeInteger(configured) && configured >= 60_000
        ? configured
        : DEFAULT_SERVICING_SYNC_INTERVAL_MS;
    this.timer = setInterval(() => void this.run(), interval);
    void this.loans
      .reconcileLegacyDisbursementDecisions()
      .then((result) => {
        if (result.evaluated > 0 || result.failed > 0) {
          this.logger.log(
            `Disbursement recovery completed: ${JSON.stringify(result)}`,
          );
        }
      })
      .catch(() => {
        this.logger.error('Disbursement recovery startup pass failed');
      });
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    const owner = randomUUID();
    const _id = 'loan-servicing';
    const duration = 120_000;
    let heartbeat: NodeJS.Timeout | undefined;
    let validUntil = 0;
    try {
      const locks = this.connection.db!.collection<{
        _id: string;
        owner: string;
        expiresAt: Date;
      }>('worker_leases');
      const expiresAt = new Date(Date.now() + duration);
      try {
        await locks.updateOne(
          { _id, expiresAt: { $lte: new Date() } },
          { $set: { owner, expiresAt } },
          { upsert: true },
        );
      } catch (error) {
        // A live lease already owns this unique _id.
        if ((error as { code?: number }).code === 11000) return;
        throw error;
      }
      validUntil = expiresAt.getTime();
      heartbeat = setInterval(() => {
        const next = new Date(Date.now() + duration);
        void locks
          .updateOne(
            { _id, owner, expiresAt: { $gt: new Date() } },
            { $set: { expiresAt: next } },
          )
          .then((result) => {
            validUntil = result.matchedCount ? next.getTime() : 0;
          })
          .catch(() => {
            validUntil = 0;
          });
      }, duration / 3);
      const result = await this.loans.syncOpenLoanServicing(
        () => Date.now() < validUntil,
      );
      recordSync(result.failed, result.debtGroupFailures);
      if (result.scanned > 0 || result.borrowers > 0) {
        this.logger.log(
          `Fineract servicing sync completed: ${JSON.stringify(result)}`,
        );
      }
    } catch {
      recordSync(1, 0);
      this.logger.error('Fineract servicing sync batch failed');
    } finally {
      if (heartbeat) {
        clearInterval(heartbeat);
        await this.connection.db
          ?.collection<{ _id: string; owner: string }>('worker_leases')
          .deleteOne({ _id, owner })
          .catch(() =>
            this.logger.warn('Servicing lease will expire automatically'),
          );
      }
      this.running = false;
    }
  }
}
