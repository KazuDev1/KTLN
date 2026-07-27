import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { AiCreditController } from './ai-credit.controller';
import { AiCreditService } from './ai-credit.service';

@Module({
  controllers: [AiCreditController],
  exports: [AiCreditService],
  imports: [DatabaseModule],
  providers: [AiCreditService],
})
export class AiCreditModule {}
