import { Module } from '@nestjs/common';
import { IntegrationsModule } from '@integrations/integrations.module';
import { FineractService } from './fineract.service';

@Module({
  exports: [FineractService],
  imports: [IntegrationsModule.register()],
  providers: [FineractService],
})
export class FineractModule {}
