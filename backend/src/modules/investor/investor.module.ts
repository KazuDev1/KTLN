import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import {
  InvestorProfile,
  InvestorProfileSchema,
} from './schemas/investor-profile.schema';
import { InvestorController } from './investor.controller';
import { InvestorService } from './investor.service';

@Module({
  controllers: [InvestorController],
  exports: [InvestorService],
  imports: [
    DatabaseModule,
    MongooseModule.forFeature([
      { name: InvestorProfile.name, schema: InvestorProfileSchema },
    ]),
  ],
  providers: [InvestorService],
})
export class InvestorModule {}
