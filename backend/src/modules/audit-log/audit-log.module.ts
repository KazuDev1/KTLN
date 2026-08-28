import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import {
  StaffUser,
  StaffUserSchema,
} from '@modules/staff/schemas/staff-user.schema';
import { AuditLogController } from './audit-log.controller';
import { AuditLogService } from './audit-log.service';

@Module({
  controllers: [AuditLogController],
  exports: [AuditLogService],
  imports: [
    MongooseModule.forFeature([
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: User.name, schema: UserSchema },
      { name: StaffUser.name, schema: StaffUserSchema },
    ]),
  ],
  providers: [AuditLogService],
})
export class AuditLogModule {}
