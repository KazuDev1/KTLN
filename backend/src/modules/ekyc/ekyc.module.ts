import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { IntegrationsModule } from '@integrations/integrations.module';
import { EkycController } from './ekyc.controller';
import { EkycService } from './ekyc.service';

@Module({
  controllers: [EkycController],
  imports: [DatabaseModule, IntegrationsModule.register()],
  providers: [EkycService],
})
export class EkycModule {}
