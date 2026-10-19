import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { AutoInvestMatchingService } from './auto-invest-matching.service';
import { JobMonitorService } from '@modules/job-monitor/job-monitor.service';
import { acceptanceMode } from '@config/admin-acceptance';

const AUTO_INVEST_INTERVAL_MS = 15_000;
const AUTO_INVEST_SOFT_BUDGET_MS = 90_000;
const AUTO_INVEST_POOL_SIZE = 100;
const AUTO_INVEST_NEAR_FULL_THRESHOLD = 0.8;

const RISK_PRIORITY: Record<string, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
};

@Injectable()
export class AutoInvestWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutoInvestWorkerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly matching: AutoInvestMatchingService,
    @Optional() private readonly monitor?: JobMonitorService,
  ) {}

  onModuleInit() {
    if (acceptanceMode() !== 'off') {
      this.logger.warn('Auto-invest startup disabled in admin acceptance mode');
      return;
    }
    this.timer = setInterval(() => void this.tick(), AUTO_INVEST_INTERVAL_MS);
    this.timer.unref();
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    const observedRun = this.monitor?.start('auto-invest');
    let observedFailure = false;
    try {
      await this.processLoans();
    } catch (error) {
      observedFailure = true;
      this.logger.error(
        `Auto Invest worker failed: ${error instanceof Error ? error.message : 'UNKNOWN_ERROR'}`,
      );
    } finally {
      if (observedRun) this.monitor?.finish(observedRun, observedFailure);
      this.running = false;
    }
  }

  private async processLoans(): Promise<void> {
    const deadline = Date.now() + AUTO_INVEST_SOFT_BUDGET_MS;
    const candidates = await this.loans
      .find({ status: 'FUNDING' })
      .select(
        'id amount fundedAmount reservedFundingAmount aiRiskLevel approvedAt createdAt autoInvestLastScannedAt',
      )
      .sort({ autoInvestLastScannedAt: 1, id: 1 })
      .limit(AUTO_INVEST_POOL_SIZE)
      .exec();

    const loans = candidates.sort((left, right) =>
      this.compareLoanPriority(left, right),
    );

    for (const loan of loans) {
      if (Date.now() >= deadline) return;
      try {
        await this.matching.matchLoan(loan.id);
      } catch (error) {
        this.logger.error(
          `Auto Invest matching failed for loan ${loan.id}: ${
            error instanceof Error ? error.message : 'UNKNOWN_ERROR'
          }`,
        );
      } finally {
        await this.loans
          .updateOne(
            { id: loan.id, status: 'FUNDING' },
            { $set: { autoInvestLastScannedAt: new Date() } },
          )
          .exec()
          .catch((error: unknown) => {
            this.logger.error(
              `Could not mark auto-invest scan for loan ${loan.id}: ${
                error instanceof Error ? error.message : 'UNKNOWN_ERROR'
              }`,
            );
          });
      }
    }
  }

  private compareLoanPriority(left: Loan, right: Loan): number {
    const leftRatio = this.fundingRatio(left);
    const rightRatio = this.fundingRatio(right);
    const leftNearFull = leftRatio >= AUTO_INVEST_NEAR_FULL_THRESHOLD;
    const rightNearFull = rightRatio >= AUTO_INVEST_NEAR_FULL_THRESHOLD;
    if (leftNearFull !== rightNearFull) return leftNearFull ? -1 : 1;
    if (leftNearFull && leftRatio !== rightRatio) return rightRatio - leftRatio;

    const riskDifference =
      (RISK_PRIORITY[left.aiRiskLevel ?? ''] ?? Number.MAX_SAFE_INTEGER) -
      (RISK_PRIORITY[right.aiRiskLevel ?? ''] ?? Number.MAX_SAFE_INTEGER);
    if (riskDifference !== 0) return riskDifference;

    const leftApprovedAt = left.approvedAt ?? left.createdAt;
    const rightApprovedAt = right.approvedAt ?? right.createdAt;
    const fifoDifference = leftApprovedAt.getTime() - rightApprovedAt.getTime();
    if (fifoDifference !== 0) return fifoDifference;
    return left.id.localeCompare(right.id);
  }

  private fundingRatio(loan: Loan): number {
    const amount = decimalToSafeNumber(loan.amount);
    if (amount <= 0) return 0;
    return Math.min(1, decimalToSafeNumber(loan.fundedAmount) / amount);
  }
}
