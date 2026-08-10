import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Contract, ContractSchema } from './schemas/contract.schema';
import { ContractController } from './contract.controller';
import { ContractService } from './contract.service';

import { LoanModule } from '@modules/loan/loan.module';
import { AuthModule } from '@modules/auth/auth.module';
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

@Module({
  controllers: [ContractController],
  exports: [ContractService],
  imports: [
    DatabaseModule,
    LoanModule,
    AuthModule,
    EkycModule,
    MongooseModule.forFeature([
      { name: Contract.name, schema: ContractSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: EkycProfile.name, schema: EkycProfileSchema },
      { name: Loan.name, schema: LoanSchema },
    ]),
  ],
  providers: [ContractService],
})
export class ContractModule {}
