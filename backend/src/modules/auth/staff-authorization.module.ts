import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import {
  StaffRolePolicy,
  StaffRolePolicySchema,
} from './schemas/staff-role-policy.schema';
import { StaffAuthorizationService } from './staff-authorization.service';

@Module({
  imports: [
    DatabaseModule,
    MongooseModule.forFeature([
      { name: StaffRolePolicy.name, schema: StaffRolePolicySchema },
    ]),
  ],
  providers: [StaffAuthorizationService],
  exports: [StaffAuthorizationService],
})
export class StaffAuthorizationModule {}
