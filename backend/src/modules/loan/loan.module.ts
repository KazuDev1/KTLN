import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Loan, LoanSchema } from './schemas/loan.schema';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '../borrower/schemas/borrower-profile.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { FineractModule } from '@modules/fineract/fineract.module';
import { LoanController } from './loan.controller';
import { LoanService } from './loan.service';
import { ReducingBalanceService } from './reducing-balance.service';

@Module({
  controllers: [LoanController],
  exports: [LoanService, ReducingBalanceService],
  imports: [
    AuthModule,
    DatabaseModule,
    FineractModule,
    MongooseModule.forFeature([
      { name: Loan.name, schema: LoanSchema },
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
    ]),
  ],
  providers: [LoanService, ReducingBalanceService],
})
export class LoanModule {}
