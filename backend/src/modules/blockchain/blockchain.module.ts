import { Module } from '@nestjs/common';
import { BlockchainService } from './blockchain.service';
import { MongooseModule } from '@nestjs/mongoose';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { ExplorerController } from './explorer.controller';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Loan.name, schema: LoanSchema }]),
  ],
  controllers: [ExplorerController],
  exports: [BlockchainService],
  providers: [BlockchainService],
})
export class BlockchainModule {}
