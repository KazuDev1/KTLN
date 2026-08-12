import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '../borrower/schemas/borrower-profile.schema';
import { AiCreditController } from './ai-credit.controller';
import { AiCreditService } from './ai-credit.service';

@Module({
  controllers: [AiCreditController],
  exports: [AiCreditService],
  imports: [
    DatabaseModule,
    MongooseModule.forFeature([
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
    ]),
  ],
  providers: [AiCreditService],
})
export class AiCreditModule {}
