import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from '@modules/system-settings/schemas/system-setting.schema';
import { TurnstileController } from './turnstile.controller';
import { TurnstileService } from './turnstile.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SystemSetting.name, schema: SystemSettingSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
    ]),
  ],
  controllers: [TurnstileController],
  providers: [TurnstileService],
  exports: [TurnstileService],
})
export class TurnstileModule {}
