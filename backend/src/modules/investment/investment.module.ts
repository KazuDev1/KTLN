import { DatabaseModule } from '@infra/database/database.module';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { AuthModule } from '@modules/auth/auth.module';
import {
  SmartOtpCredential,
  SmartOtpCredentialSchema,
} from '@modules/auth/schemas/smart-otp-credential.schema';
import {
  AutoInvestConfig,
  AutoInvestConfigSchema,
} from '@modules/auto-invest/schemas/auto-invest-config.schema';
import { BankingModule } from '@modules/banking/banking.module';
import { BlockchainModule } from '@modules/blockchain/blockchain.module';
import { ContractModule } from '@modules/contract/contract.module';
import {
  Contract,
  ContractSchema,
} from '@modules/contract/schemas/contract.schema';
import { FinancialMovementModule } from '@modules/financial-movement/financial-movement.module';
import {
  FinancialMovement,
  FinancialMovementSchema,
} from '@modules/financial-movement/schemas/financial-movement.schema';
import { FineractModule } from '@modules/fineract/fineract.module';
import { LoanModule } from '@modules/loan/loan.module';
import {
  Payment,
  PaymentSchema,
} from '@modules/payment/schemas/payment.schema';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Loan, LoanSchema } from '../loan/schemas/loan.schema';
import { INVESTMENT_READ_PROVIDERS } from './investment-read.providers';
import { InvestmentStaffController } from './investment-staff.controller';
import { InvestmentController } from './investment.controller';
import { InvestmentService } from './investment.service';
import { InvestorExitStaffController } from './investor-exit-staff.controller';
import { InvestorExitService } from './investor-exit.service';
import {
  InvestmentTransfer,
  InvestmentTransferSchema,
} from './schemas/investment-transfer.schema';
import { Investment, InvestmentSchema } from './schemas/investment.schema';
import {
  InvestorAcceptance,
  InvestorAcceptanceSchema,
} from './schemas/investor-acceptance.schema';
import {
  InvestorExitRequest,
  InvestorExitRequestSchema,
} from './schemas/investor-exit-request.schema';

@Module({
  controllers: [
    InvestmentController,
    InvestmentStaffController,
    InvestorExitStaffController,
  ],
  exports: [InvestmentService],
  imports: [
    AuthModule,
    BankingModule,
    BlockchainModule,
    DatabaseModule,
    ContractModule,
    FinancialMovementModule,
    FineractModule,
    LoanModule,
    MongooseModule.forFeature([
      { name: AutoInvestConfig.name, schema: AutoInvestConfigSchema },
      { name: Investment.name, schema: InvestmentSchema },
      { name: InvestorExitRequest.name, schema: InvestorExitRequestSchema },
      { name: InvestmentTransfer.name, schema: InvestmentTransferSchema },
      { name: FinancialMovement.name, schema: FinancialMovementSchema },
      { name: InvestorAcceptance.name, schema: InvestorAcceptanceSchema },
      { name: Contract.name, schema: ContractSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: User.name, schema: UserSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: SmartOtpCredential.name, schema: SmartOtpCredentialSchema },
    ]),
  ],
  providers: [
    InvestmentService,
    ...INVESTMENT_READ_PROVIDERS,
    InvestorExitService,
  ],
})
export class InvestmentModule {}
