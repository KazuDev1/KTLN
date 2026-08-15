import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '@modules/auth/auth.module';
import { DatabaseModule } from '@infra/database/database.module';
import {
  StaffRefreshToken,
  StaffRefreshTokenSchema,
} from './schemas/staff-refresh-token.schema';
import { StaffUser, StaffUserSchema } from './schemas/staff-user.schema';
import { StaffAuthController } from './staff-auth.controller';
import { StaffAuthService } from './staff-auth.service';
import { StaffUserController } from './staff-user.controller';
import { StaffUserService } from './staff-user.service';

@Module({
  controllers: [StaffAuthController, StaffUserController],
  exports: [StaffAuthService, StaffUserService],
  imports: [
    AuthModule,
    DatabaseModule,
    MongooseModule.forFeature([
      { name: StaffUser.name, schema: StaffUserSchema },
      { name: StaffRefreshToken.name, schema: StaffRefreshTokenSchema },
    ]),
  ],
  providers: [StaffAuthService, StaffUserService],
})
export class StaffModule {}
