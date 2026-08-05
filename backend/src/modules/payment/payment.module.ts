import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { P2pAuthModule } from '@modules/p2p-auth/p2p-auth.module';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';

@Module({
  controllers: [PaymentController],
  exports: [PaymentService],
  imports: [DatabaseModule, P2pAuthModule],
  providers: [PaymentService],
})
export class PaymentModule {}
