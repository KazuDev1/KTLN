import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '@modules/auth/auth.module';
import { AutoInvestController } from './auto-invest.controller';
import { AutoInvestService } from './auto-invest.service';
import {
  AutoInvestConfig,
  AutoInvestConfigSchema,
} from './schemas/auto-invest-config.schema';
import {
  AutoInvestExecution,
  AutoInvestExecutionSchema,
} from './schemas/auto-invest-execution.schema';
import { InvestmentModule } from '@modules/investment/investment.module';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { AutoInvestMatchingService } from './auto-invest-matching.service';
import { AutoInvestWorkerService } from './auto-invest-worker.service';
import {
  Investment,
  InvestmentSchema,
} from '@modules/investment/schemas/investment.schema';
import { BankingModule } from '@modules/banking/banking.module';
import {
  AutoInvestBudgetTransaction,
  AutoInvestBudgetTransactionSchema,
} from './schemas/auto-invest-budget-transaction.schema';
import {
  AutoInvestConfigVersion,
  AutoInvestConfigVersionSchema,
} from './schemas/auto-invest-config-version.schema';

@Module({
  controllers: [AutoInvestController],
  exports: [AutoInvestService],
  imports: [
    AuthModule,
    BankingModule,
    InvestmentModule,
    MongooseModule.forFeature([
      { name: AutoInvestConfig.name, schema: AutoInvestConfigSchema },
      {
        name: AutoInvestConfigVersion.name,
        schema: AutoInvestConfigVersionSchema,
      },
      { name: AutoInvestExecution.name, schema: AutoInvestExecutionSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: Investment.name, schema: InvestmentSchema },
      {
        name: AutoInvestBudgetTransaction.name,
        schema: AutoInvestBudgetTransactionSchema,
      },
    ]),
  ],
  providers: [
    AutoInvestService,
    AutoInvestMatchingService,
    AutoInvestWorkerService,
  ],
})
export class AutoInvestModule {}
