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

const DEFAULT_RECOVERY_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_RECOVERY_BATCH_SIZE = 20;

/** Periodically resumes submitted applications that have no valid AI score. */
@Injectable()
export class CreditScoringRecoveryService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(CreditScoringRecoveryService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly loans: LoanService,
    private readonly config: ConfigService,
    @Optional() private readonly monitor?: JobMonitorService,
  ) {}

  onModuleInit(): void {
    if (acceptanceMode() !== 'off') {
      this.logger.warn(
        'Credit recovery startup disabled in admin acceptance mode',
      );
      return;
    }
    const configuredInterval = Number(
      this.config.get<string>('CREDIT_SCORING_RECOVERY_INTERVAL_MS'),
    );
    const interval =
      Number.isSafeInteger(configuredInterval) && configuredInterval >= 60_000
        ? configuredInterval
        : DEFAULT_RECOVERY_INTERVAL_MS;
    void this.run();
    this.timer = setInterval(() => void this.run(), interval);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const observedRun = this.monitor?.start('credit-scoring-recovery');
    let observedFailure = false;
    try {
      const configuredBatch = Number(
        this.config.get<string>('CREDIT_SCORING_RECOVERY_BATCH_SIZE'),
      );
      const batchSize =
        Number.isSafeInteger(configuredBatch) && configuredBatch > 0
          ? configuredBatch
          : DEFAULT_RECOVERY_BATCH_SIZE;
      const result = await this.loans.recoverPendingAiScorings(batchSize);
      observedFailure = result.failed > 0;
      if (result.pending > 0 || result.claimed > 0) {
        this.logger.log(
          `[CREDIT_SCORING_RECOVERY] pending=${result.pending} processing=${result.claimed} success=${result.succeeded} retry=${result.retried} failed=${result.failed}`,
        );
      }
    } catch (error) {
      observedFailure = true;
      this.logger.error(
        'Credit scoring recovery batch failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      if (observedRun) this.monitor?.finish(observedRun, observedFailure);
      this.running = false;
    }
  }
}
