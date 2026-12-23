import { DatabaseModule } from '@infra/database/database.module';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { IntegrationsModule } from '@integrations/integrations.module';
import { AiPlatformModule } from '@modules/ai-platform/ai-platform.module';
import {
  AutoInvestConfig,
  AutoInvestConfigSchema,
} from '@modules/auto-invest/schemas/auto-invest-config.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { BankingModule } from '@modules/banking/banking.module';
import { BlockchainModule } from '@modules/blockchain/blockchain.module';
import {
  Contract,
  ContractSchema,
} from '@modules/contract/schemas/contract.schema';
import { CreditScoreModule } from '@modules/credit-score/credit-score.module';
import { EkycModule } from '@modules/ekyc/ekyc.module';
import {
  EkycProfile,
  EkycProfileSchema,
} from '@modules/ekyc/schemas/ekyc-profile.schema';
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
import {
  RefundBatch,
  RefundBatchSchema,
} from '@modules/investment/schemas/refund-batch.schema';
import {
  RefundItem,
  RefundItemSchema,
} from '@modules/investment/schemas/refund-item.schema';
import { NotificationModule } from '@modules/notification/notification.module';
import {
  Payment,
  PaymentSchema,
} from '@modules/payment/schemas/payment.schema';
import {
  StaffUser,
  StaffUserSchema,
} from '@modules/staff/schemas/staff-user.schema';
import { SystemSettingsModule } from '@modules/system-settings/system-settings.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '../borrower/schemas/borrower-profile.schema';
import { AiRecommendationService } from './ai-recommendation.service';
import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { CreditScoringRecoveryService } from './credit-scoring-recovery.service';
import { FundingLifecycleService } from './funding-lifecycle.service';
import { InvestorRescheduleVoteController } from './investor-reschedule-vote.controller';
import { LoanDisbursementGuardsService } from './loan-disbursement-guards.service';
import { LoanDisbursementPolicyService } from './loan-disbursement-policy.service';
import { LoanDisbursementService } from './loan-disbursement.service';
import { LoanProvisioningService } from './loan-provisioning.service';
import { LoanRepaymentReconciliationService } from './loan-repayment-reconciliation.service';
import { LoanRescheduleService } from './loan-reschedule.service';
import { LoanServicingSyncService } from './loan-servicing-sync.service';
import {
  LoanSupportingDocumentController,
  StaffLoanSupportingDocumentController,
} from './loan-supporting-document.controller';
import { LoanSupportingDocumentService } from './loan-supporting-document.service';
import { LoanWorkflowService } from './loan-workflow.service';
import { LoanController } from './loan.controller';
import { LOAN_PROVIDERS } from './loan.providers';
import { LoanService } from './loan.service';
import { OverdueServicingService } from './overdue-servicing.service';
import { PlatformFeePolicyService } from './platform-fee-policy.service';
import { PlatformFeeSettlementService } from './platform-fee-settlement.service';
import { ReducingBalanceService } from './reducing-balance.service';
import { RescheduleResolutionService } from './reschedule-resolution.service';
import {
  BorrowerCreditExposure,
  BorrowerCreditExposureSchema,
} from './schemas/borrower-credit-exposure.schema';
import {
  LoanSupportingDocument,
  LoanSupportingDocumentSchema,
} from './schemas/loan-supporting-document.schema';
import { Loan, LoanSchema } from './schemas/loan.schema';
import {
  OverdueLedger,
  OverdueLedgerSchema,
} from './schemas/overdue-ledger.schema';
import {
  PlatformFeeTransaction,
  PlatformFeeTransactionSchema,
} from './schemas/platform-fee-transaction.schema';
import {
  RescheduleRequest,
  RescheduleRequestSchema,
} from './schemas/reschedule-request.schema';
import {
  RescheduleVote,
  RescheduleVoteSchema,
} from './schemas/reschedule-vote.schema';
import { StaffLoanController } from './staff-loan.controller';

@Module({
  controllers: [
    LoanController,
    StaffLoanController,
    LoanSupportingDocumentController,
    StaffLoanSupportingDocumentController,
    InvestorRescheduleVoteController,
  ],
  exports: [
    LoanWorkflowService,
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
      {
        name: PlatformFeeTransaction.name,
        schema: PlatformFeeTransactionSchema,
      },
      { name: RefundBatch.name, schema: RefundBatchSchema },
      { name: RefundItem.name, schema: RefundItemSchema },
      { name: RescheduleRequest.name, schema: RescheduleRequestSchema },
      { name: RescheduleVote.name, schema: RescheduleVoteSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
      { name: Contract.name, schema: ContractSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Investment.name, schema: InvestmentSchema },
      { name: AutoInvestConfig.name, schema: AutoInvestConfigSchema },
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
    ...LOAN_PROVIDERS,
    LoanDisbursementPolicyService,
    LoanWorkflowService,
    LoanDisbursementService,
    LoanProvisioningService,
    LoanDisbursementGuardsService,
    LoanRepaymentReconciliationService,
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
