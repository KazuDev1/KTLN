import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { JobMonitorService } from '@modules/job-monitor/job-monitor.service';
import { ConfigService } from '@nestjs/config';
import { acceptanceMode } from '@config/admin-acceptance';
import { LoanService } from './loan.service';

const DEFAULT_SYNC_INTERVAL_MS = 5 * 60 * 1000;

@Injectable()
export class LoanServicingSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LoanServicingSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly loans: LoanService,
    private readonly config: ConfigService,
    @Optional() private readonly monitor?: JobMonitorService,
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
        : DEFAULT_SYNC_INTERVAL_MS;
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
      .catch((error) => {
        this.logger.error(
          'Disbursement recovery startup pass failed',
          error instanceof Error ? error.stack : String(error),
        );
      });
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    const observedRun = this.monitor?.start('loan-servicing');
    let observedFailure = false;
    try {
      const result = await this.loans.syncOpenLoanServicing();
      observedFailure = result.failed > 0;
      if (result.scanned > 0 || result.failed > 0) {
        this.logger.log(
          `Fineract servicing sync completed: ${JSON.stringify(result)}`,
        );
      }
    } catch (error) {
      observedFailure = true;
      this.logger.error(
        'Fineract servicing sync batch failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      if (observedRun) this.monitor?.finish(observedRun, observedFailure);
      this.running = false;
    }
  }
}
