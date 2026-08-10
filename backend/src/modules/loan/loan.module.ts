import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Loan, LoanSchema } from './schemas/loan.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { LoanController } from './loan.controller';
import { LoanService } from './loan.service';
import { ReducingBalanceService } from './reducing-balance.service';

@Module({
  controllers: [LoanController],
  exports: [LoanService, ReducingBalanceService],
  imports: [
    AuthModule,
    DatabaseModule,
    MongooseModule.forFeature([{ name: Loan.name, schema: LoanSchema }])
  ],
  providers: [LoanService, ReducingBalanceService],
})
export class LoanModule {}
