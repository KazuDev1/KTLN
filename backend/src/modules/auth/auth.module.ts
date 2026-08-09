import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { Pbkdf2PasswordHasher } from '@common/utils/pbkdf2-password-hasher.service';
import { DatabaseModule } from '@infra/database/database.module';
import { IntegrationsModule } from '@integrations/integrations.module';
import { FirebaseModule } from '@modules/firebase/firebase.module';
import { AuthController } from './auth.controller';
import { DevelopmentAdminController } from './development-admin.controller';
import { AuthService } from './auth.service';
import { PermissionService } from './permission.service';

@Module({
  controllers: [AuthController, DevelopmentAdminController],
  exports: [ApprovedEkycGuard, AuthService, JwtModule, PermissionService],
  imports: [
    DatabaseModule,
    FirebaseModule,
    IntegrationsModule.register(),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('auth.jwtSecret', 'dev-secret'),
      }),
    }),
  ],
  providers: [
    ApprovedEkycGuard,
    AuthService,
    PermissionService,
    Pbkdf2PasswordHasher,
    { provide: PASSWORD_HASHER, useExisting: Pbkdf2PasswordHasher },
  ],
})
export class AuthModule {}
