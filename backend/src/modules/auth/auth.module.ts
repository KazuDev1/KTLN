import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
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
import {
  SmartOtpCredential,
  SmartOtpCredentialSchema,
} from './schemas/smart-otp-credential.schema';
import { UserDevice, UserDeviceSchema } from './schemas/user-device.schema';
import {
  RegistrationJob,
  RegistrationJobSchema,
} from './schemas/registration-job.schema';
import {
  P2pDevelopmentCredential,
  P2pDevelopmentCredentialSchema,
} from './schemas/p2p-development-credential.schema';
import {
  RoleDefinition,
  RoleDefinitionSchema,
} from './schemas/role-definition.schema';
import {
  PermissionDefinition,
  PermissionDefinitionSchema,
} from './schemas/permission-definition.schema';
import {
  RefreshToken,
  RefreshTokenSchema,
} from './schemas/refresh-token.schema';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '../borrower/schemas/borrower-profile.schema';
import {
  InvestorProfile,
  InvestorProfileSchema,
} from '../investor/schemas/investor-profile.schema';
import {
  FineractClientMapping,
  FineractClientMappingSchema,
} from '../fineract/schemas/fineract-client.schema';
import {
  SavingsAccount,
  SavingsAccountSchema,
} from '../fineract/schemas/savings-account.schema';

@Module({
  controllers: [AuthController, DevelopmentAdminController],
  exports: [ApprovedEkycGuard, AuthService, JwtModule, PermissionService],
  imports: [
    DatabaseModule,
    FirebaseModule,
    IntegrationsModule.register(),
    MongooseModule.forFeature([
      { name: SmartOtpCredential.name, schema: SmartOtpCredentialSchema },
      { name: UserDevice.name, schema: UserDeviceSchema },
      { name: RegistrationJob.name, schema: RegistrationJobSchema },
      {
        name: P2pDevelopmentCredential.name,
        schema: P2pDevelopmentCredentialSchema,
      },
      { name: RoleDefinition.name, schema: RoleDefinitionSchema },
      { name: PermissionDefinition.name, schema: PermissionDefinitionSchema },
      { name: RefreshToken.name, schema: RefreshTokenSchema },
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
      { name: InvestorProfile.name, schema: InvestorProfileSchema },
      { name: FineractClientMapping.name, schema: FineractClientMappingSchema },
      { name: SavingsAccount.name, schema: SavingsAccountSchema },
    ]),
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
