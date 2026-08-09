import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { AuthModule } from '@modules/auth/auth.module';
import { LoanController } from './loan.controller';
import { LoanService } from './loan.service';
import { ReducingBalanceService } from './reducing-balance.service';

@Module({
  controllers: [LoanController],
  exports: [LoanService, ReducingBalanceService],
  imports: [AuthModule, DatabaseModule],
  providers: [LoanService, ReducingBalanceService],
})
export class LoanModule {}
