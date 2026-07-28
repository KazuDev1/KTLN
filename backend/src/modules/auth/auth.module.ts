import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersModule } from '@modules/users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { P2pAuthModule } from '@modules/p2p-auth/p2p-auth.module';
import { IntegrationsModule } from '@integrations/integrations.module';

@Module({
  controllers: [AuthController],
  exports: [AuthService, JwtModule],
  imports: [
    UsersModule,
    P2pAuthModule,
    IntegrationsModule.register(),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('auth.jwtSecret', 'dev-secret'),
      }),
    }),
  ],
  providers: [AuthService],
})
export class AuthModule {}
