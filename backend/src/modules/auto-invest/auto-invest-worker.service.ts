import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { AutoInvestMatchingService } from './auto-invest-matching.service';

const AUTO_INVEST_INTERVAL_MS = 15_000;
const AUTO_INVEST_LOAN_TIMEOUT_MS = 30_000;
const AUTO_INVEST_TICK_TIMEOUT_MS = 120_000;

@Injectable()
export class AutoInvestWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutoInvestWorkerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly matching: AutoInvestMatchingService,
  ) {}

  onModuleInit() {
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
    const controller = new AbortController();
    try {
      await this.withTimeout(
        this.processLoans(controller.signal),
        AUTO_INVEST_TICK_TIMEOUT_MS,
        'tick',
        () => controller.abort(),
      );
    } catch (error) {
      this.logger.error(
        `Auto Invest worker failed: ${error instanceof Error ? error.message : 'UNKNOWN_ERROR'}`,
      );
    } finally {
      this.running = false;
    }
  }

  private async processLoans(signal: AbortSignal): Promise<void> {
    const loans = await this.loans
      .find({ status: 'FUNDING' })
      .select('id')
      .sort({ createdAt: 1 })
      .limit(100)
      .lean()
      .exec();

    for (const loan of loans) {
      if (signal.aborted) return;
      try {
        await this.withTimeout(
          this.matching.matchLoan(loan.id),
          AUTO_INVEST_LOAN_TIMEOUT_MS,
          `loan ${loan.id}`,
        );
      } catch (error) {
        this.logger.error(
          `Auto Invest matching failed for loan ${loan.id}: ${
            error instanceof Error ? error.message : 'UNKNOWN_ERROR'
          }`,
        );
      }
    }
  }

  private async withTimeout<T>(
    operation: Promise<T>,
    timeoutMs: number,
    operationName: string,
    onTimeout?: () => void,
  ): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        onTimeout?.();
        reject(new Error(`${operationName} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      timer.unref();
    });

    try {
      return await Promise.race([operation, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
