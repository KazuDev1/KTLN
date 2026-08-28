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
import { PaymentService } from './payment.service';

@Module({
  controllers: [PaymentController, PaymentStaffController],
  exports: [PaymentService],
  imports: [
    AuthModule,
    DatabaseModule,
    LoanModule,
    MongooseModule.forFeature([
      { name: Payment.name, schema: PaymentSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [PaymentService],
})
export class PaymentModule {}
