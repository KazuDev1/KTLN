import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '@modules/auth/auth.module';
import { BankingModule } from '@modules/banking/banking.module';
import { FinancialMovementModule } from '@modules/financial-movement/financial-movement.module';
import {
  FinancialMovement,
  FinancialMovementSchema,
} from '@modules/financial-movement/schemas/financial-movement.schema';
import { FineractModule } from '@modules/fineract/fineract.module';
import {
  Investment,
  InvestmentSchema,
} from '@modules/investment/schemas/investment.schema';
import { LoanModule } from '@modules/loan/loan.module';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import {
  PlatformFeeTransaction,
  PlatformFeeTransactionSchema,
} from '@modules/loan/schemas/platform-fee-transaction.schema';
import { NotificationModule } from '@modules/notification/notification.module';
import { PaymentModule } from '@modules/payment/payment.module';
import {
  Payment,
  PaymentSchema,
} from '@modules/payment/schemas/payment.schema';
import {
  InvestorSettlementController,
  BorrowerInvestorSettlementController,
} from './investor-settlement.controller';
import { InvestorSettlementStaffController } from './investor-settlement-staff.controller';
import { InvestorSettlementService } from './investor-settlement.service';
import {
  InvestorSettlementRequest,
  InvestorSettlementRequestSchema,
} from './schemas/investor-settlement-request.schema';

@Module({
  controllers: [
    InvestorSettlementController,
    BorrowerInvestorSettlementController,
    InvestorSettlementStaffController,
  ],
  imports: [
    AuthModule,
    BankingModule,
    FinancialMovementModule,
    FineractModule,
    LoanModule,
    NotificationModule,
    PaymentModule,
    MongooseModule.forFeature([
      {
        name: InvestorSettlementRequest.name,
        schema: InvestorSettlementRequestSchema,
      },
      { name: Loan.name, schema: LoanSchema },
      { name: Investment.name, schema: InvestmentSchema },
      {
        name: PlatformFeeTransaction.name,
        schema: PlatformFeeTransactionSchema,
      },
      { name: FinancialMovement.name, schema: FinancialMovementSchema },
      { name: Payment.name, schema: PaymentSchema },
    ]),
  ],
  providers: [InvestorSettlementService],
})
export class InvestorSettlementModule {}
