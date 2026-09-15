import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IntegrationsModule } from '@integrations/integrations.module';
import { FineractModule } from '@modules/fineract/fineract.module';
import { BankingController } from './banking.controller';
import { BankingService } from './banking.service';
import {
  FineractSavingsAccountMapping,
  FineractSavingsAccountMappingSchema,
} from './schemas/fineract-savings-account-mapping.schema';
import { User, UserSchema } from '@modules/users/schemas/user.schema';

@Module({
  controllers: [BankingController],
  imports: [
    IntegrationsModule.register(),
    FineractModule,
    MongooseModule.forFeature([
      {
        name: FineractSavingsAccountMapping.name,
        schema: FineractSavingsAccountMappingSchema,
      },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [BankingService],
  exports: [BankingService],
})
export class BankingModule {}
