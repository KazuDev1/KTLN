import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { AuthModule } from '@modules/auth/auth.module';
import { LoanModule } from '@modules/loan/loan.module';
import { InvestmentController } from './investment.controller';
import { InvestmentService } from './investment.service';

@Module({
  controllers: [InvestmentController],
  exports: [InvestmentService],
  imports: [AuthModule, DatabaseModule, LoanModule],
  providers: [InvestmentService],
})
export class InvestmentModule {}
