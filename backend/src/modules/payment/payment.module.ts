import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { AuthModule } from '@modules/auth/auth.module';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';

@Module({
  controllers: [PaymentController],
  exports: [PaymentService],
  imports: [AuthModule, DatabaseModule],
  providers: [PaymentService],
})
export class PaymentModule {}
