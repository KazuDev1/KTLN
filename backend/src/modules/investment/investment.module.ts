import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Investment, InvestmentSchema } from './schemas/investment.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { LoanModule } from '@modules/loan/loan.module';
import { Loan, LoanSchema } from '../loan/schemas/loan.schema';
import { FineractModule } from '@modules/fineract/fineract.module';
import { InvestmentController } from './investment.controller';
import { InvestmentService } from './investment.service';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';

@Module({
  controllers: [InvestmentController],
  exports: [InvestmentService],
  imports: [
    AuthModule,
    DatabaseModule,
    FineractModule,
    LoanModule,
    MongooseModule.forFeature([
      { name: Investment.name, schema: InvestmentSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: Loan.name, schema: LoanSchema },
    ]),
  ],
  providers: [InvestmentService],
})
export class InvestmentModule {}
