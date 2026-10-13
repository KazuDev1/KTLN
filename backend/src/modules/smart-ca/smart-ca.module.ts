import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IntegrationsModule } from '@integrations/integrations.module';
import {
  SmartCaConnection,
  SmartCaConnectionSchema,
} from './schemas/smart-ca-connection.schema';
import {
  SmartCaOAuthState,
  SmartCaOAuthStateSchema,
} from './schemas/smart-ca-oauth-state.schema';
import {
  SmartCaController,
  SmartCaOAuthController,
} from './smart-ca.controller';
import { SmartCaOAuthService } from './smart-ca-oauth.service';
import { SmartCaAccountService } from './smart-ca-account.service';

@Module({
  controllers: [SmartCaController, SmartCaOAuthController],
  exports: [SmartCaAccountService, SmartCaOAuthService],
  imports: [
    IntegrationsModule.register(),
    MongooseModule.forFeature([
      { name: SmartCaConnection.name, schema: SmartCaConnectionSchema },
      { name: SmartCaOAuthState.name, schema: SmartCaOAuthStateSchema },
    ]),
  ],
  providers: [SmartCaAccountService, SmartCaOAuthService],
})
export class SmartCaModule {}
