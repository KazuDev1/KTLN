import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { EkycProfile, EkycProfileSchema } from './schemas/ekyc-profile.schema';
import { EkycSession, EkycSessionSchema } from './schemas/ekyc-session.schema';
import {
  EkycDocument,
  EkycDocumentSchema,
} from './schemas/ekyc-document.schema';
import {
  EkycWebhookEvent,
  EkycWebhookEventSchema,
} from './schemas/ekyc-webhook-event.schema';
import { IntegrationsModule } from '@integrations/integrations.module';
import { NotificationModule } from '@modules/notification/notification.module';
import { EkycController } from './ekyc.controller';
import { EkycAdminController } from './ekyc-admin.controller';
import { EkycService } from './ekyc.service';
@Module({
  controllers: [EkycController, EkycAdminController],
  imports: [
    DatabaseModule,
    IntegrationsModule.register(),
    NotificationModule,
    MongooseModule.forFeature([
      { name: EkycProfile.name, schema: EkycProfileSchema },
      { name: EkycSession.name, schema: EkycSessionSchema },
      { name: EkycDocument.name, schema: EkycDocumentSchema },
      { name: EkycWebhookEvent.name, schema: EkycWebhookEventSchema },
    ]),
  ],
  providers: [EkycService],
  exports: [EkycService],
})
export class EkycModule {}
