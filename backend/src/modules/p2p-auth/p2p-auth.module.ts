import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { DatabaseModule } from '@infra/database/database.module';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { Pbkdf2PasswordHasher } from '@common/utils/pbkdf2-password-hasher.service';
import { IntegrationsModule } from '@integrations/integrations.module';
import { P2pAuthService } from './p2p-auth.service';
import { PermissionService } from './permission.service';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import { FirebaseModule } from '@modules/firebase/firebase.module';

@Module({
  exports: [ApprovedEkycGuard, P2pAuthService, PermissionService],
  imports: [
    DatabaseModule,
    FirebaseModule,
    IntegrationsModule.register(),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('auth.jwtSecret', 'dev-secret'),
      }),
    }),
  ],
  providers: [
    P2pAuthService,
    ApprovedEkycGuard,
    PermissionService,
    Pbkdf2PasswordHasher,
    { provide: PASSWORD_HASHER, useExisting: Pbkdf2PasswordHasher },
  ],
})
export class P2pAuthModule {}
