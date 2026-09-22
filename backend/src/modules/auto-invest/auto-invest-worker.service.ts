import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { AutoInvestMatchingService } from './auto-invest-matching.service';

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
    this.timer = setInterval(() => void this.tick(), 15_000);
    this.timer.unref();
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const loans = await this.loans
        .find({ status: 'FUNDING' })
        .select('id')
        .sort({ createdAt: 1 })
        .limit(100)
        .lean()
        .exec();
      for (const loan of loans) {
        await this.matching.matchLoan(loan.id);
      }
    } catch (error) {
      this.logger.error(
        `Auto Invest worker failed: ${error instanceof Error ? error.message : 'UNKNOWN_ERROR'}`,
      );
    } finally {
      this.running = false;
    }
  }
}
