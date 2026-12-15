import { Module } from '@nestjs/common';
import {
  acceptanceMode,
  acceptanceMongoOptions,
} from '@config/admin-acceptance';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { resolve } from 'path';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { PrincipalTypeGuard } from '@common/guards/principal-type.guard';
import { RolesGuard } from '@common/guards/roles.guard';
import { SecurityRateLimitGuard } from '@common/security/security-rate-limit.guard';
import { SecurityRateLimitModule } from '@common/security/security-rate-limit.module';
import {
  appConfig,
  authConfig,
  databaseConfig,
  firebaseConfig,
  integrationsConfig,
  storageConfig,
  validateEnv,
} from '@config/index';
import { LoggerModule } from '@common/logger';
import { UsersModule } from '@modules/users/users.module';
import { AuthModule } from '@modules/auth/auth.module';
import { HealthModule } from '@modules/health/health.module';
import { EkycModule } from '@modules/ekyc/ekyc.module';
import { AiCreditModule } from '@modules/ai-credit/ai-credit.module';
import { BlockchainModule } from '@modules/blockchain/blockchain.module';
import { BorrowerModule } from '@modules/borrower/borrower.module';
import { ContractModule } from '@modules/contract/contract.module';
import { FineractModule } from '@modules/fineract/fineract.module';
import { InvestmentModule } from '@modules/investment/investment.module';
import { InvestorModule } from '@modules/investor/investor.module';
import { LoanModule } from '@modules/loan/loan.module';
import { NotificationModule } from '@modules/notification/notification.module';
import { PaymentModule } from '@modules/payment/payment.module';
import { BankingModule } from '@modules/banking/banking.module';
import { StaffModule } from '@modules/staff/staff.module';
import { SystemSettingsModule } from '@modules/system-settings/system-settings.module';
import { FinancialMovementModule } from '@modules/financial-movement/financial-movement.module';
import { AutoInvestModule } from '@modules/auto-invest/auto-invest.module';
import { InvestorSettlementModule } from '@modules/investor-settlement/investor-settlement.module';
import { SmartCaModule } from '@modules/smart-ca/smart-ca.module';
import { AiPlatformModule } from '@modules/ai-platform/ai-platform.module';
import { AiCopilotModule } from '@modules/ai-copilot/ai-copilot.module';
import { TurnstileModule } from '@modules/turnstile/turnstile.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: resolve(process.cwd(), '.env'),
      isGlobal: true,
      load: [
        appConfig,
        authConfig,
        databaseConfig,
        integrationsConfig,
        storageConfig,
        firebaseConfig,
      ],
      validate: validateEnv,
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...acceptanceMongoOptions(
          acceptanceMode(),
          config.get<string>('app.environment', 'development'),
        ),
        dbName: config.getOrThrow<string>('database.dbName'),
        serverSelectionTimeoutMS: 10_000,
        uri: config.getOrThrow<string>('database.uri'),
      }),
    }),
    LoggerModule,
    SecurityRateLimitModule,
    HealthModule,
    UsersModule,
    AuthModule,
    EkycModule,
    BorrowerModule,
    InvestorModule,
    LoanModule,
    InvestmentModule,
    ContractModule,
    PaymentModule,
    BankingModule,
    NotificationModule,
    BlockchainModule,
    FineractModule,
    AiCreditModule,
    StaffModule,
    SystemSettingsModule,
    FinancialMovementModule,
    AutoInvestModule,
    InvestorSettlementModule,
    SmartCaModule,
    AiPlatformModule,
    AiCopilotModule,
    TurnstileModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SecurityRateLimitGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PrincipalTypeGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule {}
