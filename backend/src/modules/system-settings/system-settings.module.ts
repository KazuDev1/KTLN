import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from './schemas/system-setting.schema';
import { SystemSettingsController } from './system-settings.controller';
import { SystemSettingsService } from './system-settings.service';
import { DatabaseMaintenanceService } from './database-maintenance.service';

@Module({
  controllers: [SystemSettingsController],
  exports: [SystemSettingsService],
  imports: [
    MongooseModule.forFeature([
      { name: SystemSetting.name, schema: SystemSettingSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
    ]),
  ],
  providers: [DatabaseMaintenanceService, SystemSettingsService],
})
export class SystemSettingsModule {}
