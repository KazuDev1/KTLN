import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { BorrowerController } from './borrower.controller';
import { BorrowerService } from './borrower.service';

@Module({
  controllers: [BorrowerController],
  exports: [BorrowerService],
  imports: [DatabaseModule],
  providers: [BorrowerService],
})
export class BorrowerModule {}
