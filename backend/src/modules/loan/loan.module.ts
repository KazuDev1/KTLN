import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { P2pAuthModule } from '@modules/p2p-auth/p2p-auth.module';
import { LoanController } from './loan.controller';
import { LoanService } from './loan.service';
import { ReducingBalanceService } from './reducing-balance.service';

@Module({
  controllers: [LoanController],
  exports: [LoanService, ReducingBalanceService],
  imports: [DatabaseModule, P2pAuthModule],
  providers: [LoanService, ReducingBalanceService],
})
export class LoanModule {}
