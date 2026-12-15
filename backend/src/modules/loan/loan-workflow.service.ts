import { InjectModel } from '@nestjs/mongoose';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { Model } from 'mongoose';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { BlockchainService } from '@modules/blockchain/blockchain.service';
import { blockchainFailureCode } from './loan-blockchain-error';

@Injectable()
export class LoanWorkflowService {
  private readonly logger = new Logger(LoanWorkflowService.name);
  constructor(
    @Optional() private readonly blockchain?: BlockchainService,
    @Optional()
    @InjectModel(Investment.name)
    private readonly investmentModel?: Model<Investment>,
  ) {}

  async recordWorkflowEvent(input: {
    aggregateType: 'LOAN' | 'INVESTMENT';
    aggregateId: string;
    eventType: string;
    actorRole: 'BORROWER' | 'INVESTOR' | 'ADMIN' | 'SYSTEM';
    actorId: string;
    subjectId?: string;
    idempotencyKey: string;
    details: Record<string, string | number>;
    occurredAt?: Date | string;
  }) {
    if (!this.blockchain) return;
    try {
      await this.blockchain.recordWorkflowEvent(input);
    } catch (error: unknown) {
      this.logger.warn(
        `Blockchain workflow event failed: ${blockchainFailureCode(error)}`,
      );
    }
  }

  async activateLoanInvestments(loanId: string) {
    if (!this.investmentModel) return;
    await this.investmentModel
      .updateMany(
        { loanId, status: 'CONFIRMED' },
        { $set: { status: 'ACTIVE' } },
      )
      .exec();
  }
}
