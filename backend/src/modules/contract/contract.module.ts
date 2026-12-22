import { DatabaseModule } from '@infra/database/database.module';
import {
  Investment,
  InvestmentSchema,
} from '@modules/investment/schemas/investment.schema';
import {
  InvestorAcceptance,
  InvestorAcceptanceSchema,
} from '@modules/investment/schemas/investor-acceptance.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ContractStaffController } from './contract-staff.controller';
import { BorrowerContractsController } from './borrower-contracts.controller';
import { ContractController } from './contract.controller';
import { CONTRACT_PROVIDERS } from './contract.providers';
import { ContractService } from './contract.service';
import { InvestorContractController } from './investor-contract.controller';
import { Contract, ContractSchema } from './schemas/contract.schema';
import {
  SmartCaSigningTransaction,
  SmartCaSigningTransactionSchema,
} from './schemas/smart-ca-signing-transaction.schema';

import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { IntegrationsModule } from '@integrations/integrations.module';
import { EkycModule } from '@modules/ekyc/ekyc.module';
import {
  EkycProfile,
  EkycProfileSchema,
} from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LoanModule } from '@modules/loan/loan.module';
import {
  LoanSupportingDocument,
  LoanSupportingDocumentSchema,
} from '@modules/loan/schemas/loan-supporting-document.schema';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { SmartCaModule } from '@modules/smart-ca/smart-ca.module';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import { SmartCaReconciliationWorkerService } from './smart-ca-reconciliation-worker.service';

@Module({
  controllers: [
    BorrowerContractsController,
    ContractController,
    ContractStaffController,
    InvestorContractController,
  ],
  exports: [ContractService],
  imports: [
    DatabaseModule,
    LoanModule,
    EkycModule,
    IntegrationsModule.register(),
    SmartCaModule,
    MongooseModule.forFeature([
      { name: Contract.name, schema: ContractSchema },
      { name: Investment.name, schema: InvestmentSchema },
      { name: InvestorAcceptance.name, schema: InvestorAcceptanceSchema },
      {
        name: SmartCaSigningTransaction.name,
        schema: SmartCaSigningTransactionSchema,
      },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: EkycProfile.name, schema: EkycProfileSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: User.name, schema: UserSchema },
      {
        name: LoanSupportingDocument.name,
        schema: LoanSupportingDocumentSchema,
      },
    ]),
  ],
  providers: [
    ContractService,
    ...CONTRACT_PROVIDERS,
    SmartCaReconciliationWorkerService,
  ],
})
export class ContractModule {}
