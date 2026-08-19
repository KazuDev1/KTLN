import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Contract, ContractSchema } from './schemas/contract.schema';
import { ContractController } from './contract.controller';
import { ContractService } from './contract.service';
import {
  SmartCaSigningTransaction,
  SmartCaSigningTransactionSchema,
} from './schemas/smart-ca-signing-transaction.schema';

import { LoanModule } from '@modules/loan/loan.module';
import { EkycModule } from '@modules/ekyc/ekyc.module';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import {
  EkycProfile,
  EkycProfileSchema,
} from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import { IntegrationsModule } from '@integrations/integrations.module';

@Module({
  controllers: [ContractController],
  exports: [ContractService],
  imports: [
    DatabaseModule,
    LoanModule,
    EkycModule,
    IntegrationsModule.register(),
    MongooseModule.forFeature([
      { name: Contract.name, schema: ContractSchema },
      { name: SmartCaSigningTransaction.name, schema: SmartCaSigningTransactionSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: EkycProfile.name, schema: EkycProfileSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [ContractService],
})
export class ContractModule {}
