import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from './schemas/borrower-profile.schema';
import { BorrowerController } from './borrower.controller';
import { BorrowerService } from './borrower.service';

@Module({
  controllers: [BorrowerController],
  exports: [BorrowerService],
  imports: [
    DatabaseModule,
    MongooseModule.forFeature([
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
    ]),
  ],
  providers: [BorrowerService],
})
export class BorrowerModule {}
