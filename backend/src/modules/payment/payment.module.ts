import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import { Loan, LoanSchema } from '../loan/schemas/loan.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { LoanModule } from '@modules/loan/loan.module';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';

@Module({
  controllers: [PaymentController],
  exports: [PaymentService],
  imports: [
    AuthModule,
    DatabaseModule,
    LoanModule,
    MongooseModule.forFeature([
      { name: Payment.name, schema: PaymentSchema },
      { name: Loan.name, schema: LoanSchema },
    ]),
  ],
  providers: [PaymentService],
})
export class PaymentModule {}
