import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { IntegrationsModule } from '@integrations/integrations.module';
import { NotificationModule } from '@modules/notification/notification.module';
import { EkycController } from './ekyc.controller';
import { EkycAdminController } from './ekyc-admin.controller';
import { EkycService } from './ekyc.service';

@Module({
  controllers: [EkycController, EkycAdminController],
  imports: [DatabaseModule, IntegrationsModule.register(), NotificationModule],
  providers: [EkycService],
})
export class EkycModule {}
