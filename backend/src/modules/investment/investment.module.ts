import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { P2pAuthModule } from '@modules/p2p-auth/p2p-auth.module';
import { LoanModule } from '@modules/loan/loan.module';
import { InvestmentController } from './investment.controller';
import { InvestmentService } from './investment.service';

@Module({
  controllers: [InvestmentController],
  exports: [InvestmentService],
  imports: [DatabaseModule, LoanModule, P2pAuthModule],
  providers: [InvestmentService],
})
export class InvestmentModule {}
