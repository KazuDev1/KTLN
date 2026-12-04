import { Module } from '@nestjs/common';
import { BlockchainService } from './blockchain.service';
import { MongooseModule } from '@nestjs/mongoose';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { ExplorerController } from './explorer.controller';
import {
  BlockchainWorkflowOutbox,
  BlockchainWorkflowOutboxSchema,
} from './schemas/blockchain-workflow-outbox.schema';
import { BlockchainWorkflowOutboxWorkerService } from './blockchain-workflow-outbox.worker';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Loan.name, schema: LoanSchema },
      {
        name: BlockchainWorkflowOutbox.name,
        schema: BlockchainWorkflowOutboxSchema,
      },
    ]),
  ],
  controllers: [ExplorerController],
  exports: [BlockchainService],
  providers: [BlockchainService, BlockchainWorkflowOutboxWorkerService],
})
export class BlockchainModule {}
