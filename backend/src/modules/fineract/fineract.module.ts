import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { IntegrationsModule } from '@integrations/integrations.module';
import {
  FineractClientMapping,
  FineractClientMappingSchema,
} from './schemas/fineract-client.schema';
import {
  SavingsAccount,
  SavingsAccountSchema,
} from './schemas/savings-account.schema';
import { FineractService } from './fineract.service';
import { User, UserSchema } from '@modules/users/schemas/user.schema';

@Module({
  exports: [FineractService],
  imports: [
    DatabaseModule,
    IntegrationsModule.register(),
    MongooseModule.forFeature([
      { name: FineractClientMapping.name, schema: FineractClientMappingSchema },
      { name: SavingsAccount.name, schema: SavingsAccountSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [FineractService],
})
export class FineractModule {}
