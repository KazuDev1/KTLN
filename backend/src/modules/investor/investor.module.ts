import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { InvestorController } from './investor.controller';
import { InvestorService } from './investor.service';

@Module({
  controllers: [InvestorController],
  exports: [InvestorService],
  imports: [DatabaseModule],
  providers: [InvestorService],
})
export class InvestorModule {}
