import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Loan, LoanSchema } from './schemas/loan.schema';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '../borrower/schemas/borrower-profile.schema';
import {
  Contract,
  ContractSchema,
} from '@modules/contract/schemas/contract.schema';
import {
  Payment,
  PaymentSchema,
} from '@modules/payment/schemas/payment.schema';
import {
  Investment,
  InvestmentSchema,
} from '@modules/investment/schemas/investment.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { FineractModule } from '@modules/fineract/fineract.module';
import { IntegrationsModule } from '@integrations/integrations.module';
import { NotificationModule } from '@modules/notification/notification.module';
import { LoanController } from './loan.controller';
import { StaffLoanController } from './staff-loan.controller';
import { LoanService } from './loan.service';
import { ReducingBalanceService } from './reducing-balance.service';
import { CreditScoreModule } from '@modules/credit-score/credit-score.module';
import {
  EkycProfile,
  EkycProfileSchema,
} from '@modules/ekyc/schemas/ekyc-profile.schema';
import { BlockchainModule } from '@modules/blockchain/blockchain.module';
import { EkycModule } from '@modules/ekyc/ekyc.module';
import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';
import {
  StaffUser,
  StaffUserSchema,
} from '@modules/staff/schemas/staff-user.schema';
import {
  LoanSupportingDocument,
  LoanSupportingDocumentSchema,
} from './schemas/loan-supporting-document.schema';
import {
  LoanSupportingDocumentController,
  StaffLoanSupportingDocumentController,
} from './loan-supporting-document.controller';
import { LoanSupportingDocumentService } from './loan-supporting-document.service';
import { AiRecommendationService } from './ai-recommendation.service';
import { SystemSettingsModule } from '@modules/system-settings/system-settings.module';
import { AiPlatformModule } from '@modules/ai-platform/ai-platform.module';
import { BankingModule } from '@modules/banking/banking.module';
import { FinancialMovementModule } from '@modules/financial-movement/financial-movement.module';
import {
  FinancialMovement,
  FinancialMovementSchema,
} from '@modules/financial-movement/schemas/financial-movement.schema';
import { LoanServicingSyncService } from './loan-servicing-sync.service';
import { CreditScoringRecoveryService } from './credit-scoring-recovery.service';
import { OverdueLedger, OverdueLedgerSchema } from './schemas/overdue-ledger.schema';
import { OverdueServicingService } from './overdue-servicing.service';
import {
  BorrowerCreditExposure,
  BorrowerCreditExposureSchema,
} from './schemas/borrower-credit-exposure.schema';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { PlatformFeeTransaction, PlatformFeeTransactionSchema } from './schemas/platform-fee-transaction.schema';
import { PlatformFeePolicyService } from './platform-fee-policy.service';
import { PlatformFeeSettlementService } from './platform-fee-settlement.service';
import { FundingLifecycleService } from './funding-lifecycle.service';
import { RefundBatch, RefundBatchSchema } from '@modules/investment/schemas/refund-batch.schema';
import { RefundItem, RefundItemSchema } from '@modules/investment/schemas/refund-item.schema';
import {
  RescheduleRequest,
  RescheduleRequestSchema,
} from './schemas/reschedule-request.schema';
import {
  RescheduleVote,
  RescheduleVoteSchema,
} from './schemas/reschedule-vote.schema';
import { LoanRescheduleService } from './loan-reschedule.service';
import { InvestorRescheduleVoteController } from './investor-reschedule-vote.controller';
import { RescheduleResolutionService } from './reschedule-resolution.service';
import { AuditLog, AuditLogSchema } from '@infra/database/schemas/audit/audit-log.schema';

@Module({
  controllers: [
    LoanController,
    StaffLoanController,
    LoanSupportingDocumentController,
    StaffLoanSupportingDocumentController,
    InvestorRescheduleVoteController,
  ],
  exports: [
    LoanService,
    ReducingBalanceService,
    BorrowingCapacityService,
    FundingLifecycleService,
    AiRecommendationService,
  ],
  imports: [
    AuthModule,
    BankingModule,
    BlockchainModule,
    DatabaseModule,
    FineractModule,
    FinancialMovementModule,
    NotificationModule,
    SystemSettingsModule,
    AiPlatformModule,
    IntegrationsModule.register(),
    CreditScoreModule,
    EkycModule,
    MongooseModule.forFeature([
      { name: Loan.name, schema: LoanSchema },
      {
        name: BorrowerCreditExposure.name,
        schema: BorrowerCreditExposureSchema,
      },
      { name: OverdueLedger.name, schema: OverdueLedgerSchema },
      { name: PlatformFeeTransaction.name, schema: PlatformFeeTransactionSchema },
      { name: RefundBatch.name, schema: RefundBatchSchema },
      { name: RefundItem.name, schema: RefundItemSchema },
      { name: RescheduleRequest.name, schema: RescheduleRequestSchema },
      { name: RescheduleVote.name, schema: RescheduleVoteSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
      { name: Contract.name, schema: ContractSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Investment.name, schema: InvestmentSchema },
      { name: FinancialMovement.name, schema: FinancialMovementSchema },
      { name: EkycProfile.name, schema: EkycProfileSchema },
      { name: StaffUser.name, schema: StaffUserSchema },
      {
        name: LoanSupportingDocument.name,
        schema: LoanSupportingDocumentSchema,
      },
    ]),
  ],
  providers: [
    LoanService,
    LoanRescheduleService,
    RescheduleResolutionService,
    BorrowingCapacityService,
    PlatformFeePolicyService,
    PlatformFeeSettlementService,
    FundingLifecycleService,
    LoanServicingSyncService,
    OverdueServicingService,
    CreditScoringRecoveryService,
    ReducingBalanceService,
    BorrowerCreditHistoryDerivationService,
    LoanSupportingDocumentService,
    AiRecommendationService,
  ],
})
export class LoanModule {}
