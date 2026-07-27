import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { ContractController } from './contract.controller';
import { ContractService } from './contract.service';

@Module({
  controllers: [ContractController],
  exports: [ContractService],
  imports: [DatabaseModule],
  providers: [ContractService],
})
export class ContractModule {}
