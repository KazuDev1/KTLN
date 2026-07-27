import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';

@Module({
  controllers: [NotificationController],
  exports: [NotificationService],
  imports: [DatabaseModule],
  providers: [NotificationService],
})
export class NotificationModule {}
