import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '@modules/borrower/schemas/borrower-profile.schema';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { CreditScoreController } from './credit-score.controller';
import { CreditScoreService } from './credit-score.service';
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
      { name: Loan.name, schema: LoanSchema },
    ]),
  ],
  controllers: [CreditScoreController],
  providers: [CreditScoreService],
  exports: [CreditScoreService],
})
export class CreditScoreModule {}
