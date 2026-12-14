import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import { Loan, LoanSchema } from '../loan/schemas/loan.schema';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { LoanModule } from '@modules/loan/loan.module';
import { PaymentController } from './payment.controller';
import { PaymentStaffController } from './payment-staff.controller';
import { BorrowerPayoffController } from './borrower-payoff.controller';
import { PaymentService } from './payment.service';
import { BlockchainModule } from '@modules/blockchain/blockchain.module';
import { InvestorRepaymentAllocationService } from './investor-repayment-allocation.service';
import {
  Investment,
  InvestmentSchema,
} from '@modules/investment/schemas/investment.schema';
import {
  FinancialMovement,
  FinancialMovementSchema,
} from '@modules/financial-movement/schemas/financial-movement.schema';
import { BankingModule } from '@modules/banking/banking.module';
import { FineractModule } from '@modules/fineract/fineract.module';
import { FinancialMovementModule } from '@modules/financial-movement/financial-movement.module';
import {
  AutoInvestConfig,
  AutoInvestConfigSchema,
} from '@modules/auto-invest/schemas/auto-invest-config.schema';

@Module({
  controllers: [
    PaymentController,
    PaymentStaffController,
    BorrowerPayoffController,
  ],
  exports: [PaymentService],
  imports: [
    AuthModule,
    BankingModule,
    BlockchainModule,
    DatabaseModule,
    FinancialMovementModule,
    FineractModule,
    LoanModule,
    MongooseModule.forFeature([
      { name: Payment.name, schema: PaymentSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: User.name, schema: UserSchema },
      { name: Investment.name, schema: InvestmentSchema },
      { name: FinancialMovement.name, schema: FinancialMovementSchema },
      { name: AutoInvestConfig.name, schema: AutoInvestConfigSchema },
    ]),
  ],
  providers: [InvestorRepaymentAllocationService, PaymentService],
})
export class PaymentModule {}
