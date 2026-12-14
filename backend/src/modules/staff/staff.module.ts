import { DatabaseModule } from '@infra/database/database.module';
import { IntegrationsModule } from '@integrations/integrations.module';
import { AuthModule } from '@modules/auth/auth.module';
import { StaffAuthorizationModule } from '@modules/auth/staff-authorization.module';
import { BlockchainModule } from '@modules/blockchain/blockchain.module';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '@modules/borrower/schemas/borrower-profile.schema';
import { CreditScoreModule } from '@modules/credit-score/credit-score.module';
import {
  EkycProfile,
  EkycProfileSchema,
} from '@modules/ekyc/schemas/ekyc-profile.schema';
import { FineractModule } from '@modules/fineract/fineract.module';
import {
  FineractClientMapping,
  FineractClientMappingSchema,
} from '@modules/fineract/schemas/fineract-client.schema';
import {
  SavingsAccount,
  SavingsAccountSchema,
} from '@modules/fineract/schemas/savings-account.schema';
import {
  Investment,
  InvestmentSchema,
} from '@modules/investment/schemas/investment.schema';
import {
  InvestorProfile,
  InvestorProfileSchema,
} from '@modules/investor/schemas/investor-profile.schema';
import { LoanModule } from '@modules/loan/loan.module';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import {
  Payment,
  PaymentSchema,
} from '@modules/payment/schemas/payment.schema';
import { TurnstileModule } from '@modules/turnstile/turnstile.module';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ANALYTICS_PROVIDERS } from './analytics/analytics.providers';
import { StaffAnalyticsController } from './analytics/staff-analytics.controller';
import { StaffAnalyticsService } from './analytics/staff-analytics.service';
import { ExpansionController } from './expansion/expansion.controller';
import { ExpansionService } from './expansion/expansion.service';
import {
  StaffRefreshToken,
  StaffRefreshTokenSchema,
} from './schemas/staff-refresh-token.schema';
import { StaffUser, StaffUserSchema } from './schemas/staff-user.schema';
import { StaffAuthController } from './staff-auth.controller';
import { StaffAuthService } from './staff-auth.service';
import { StaffCustomerDirectoryController } from './staff-customer-directory.controller';
import { StaffCustomerDirectoryService } from './staff-customer-directory.service';
import { StaffDashboardController } from './staff-dashboard.controller';
import { StaffDashboardService } from './staff-dashboard.service';
import { StaffFinancialController } from './staff-financial.controller';
import { StaffGlobalSearchController } from './staff-global-search.controller';
import { StaffGlobalSearchService } from './staff-global-search.service';
import { StaffRolesController } from './staff-roles.controller';
import { StaffRolesService } from './staff-roles.service';
import { StaffStorageController } from './staff-storage.controller';
import { StaffUserController } from './staff-user.controller';
import { StaffUserService } from './staff-user.service';

@Module({
  controllers: [
    ExpansionController,
    StaffAnalyticsController,
    StaffAuthController,
    StaffUserController,
    StaffCustomerDirectoryController,
    StaffDashboardController,
    StaffFinancialController,
    StaffStorageController,
    StaffRolesController,
    StaffGlobalSearchController,
  ],
  exports: [StaffAuthService, StaffUserService, StaffRolesService],
  imports: [
    StaffAuthorizationModule,
    BlockchainModule,
    CreditScoreModule,
    LoanModule,
    AuthModule,
    TurnstileModule,
    DatabaseModule,
    FineractModule,
    IntegrationsModule.register(),
    MongooseModule.forFeature([
      { name: StaffUser.name, schema: StaffUserSchema },
      { name: StaffRefreshToken.name, schema: StaffRefreshTokenSchema },
      { name: User.name, schema: UserSchema },
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
      { name: InvestorProfile.name, schema: InvestorProfileSchema },
      { name: EkycProfile.name, schema: EkycProfileSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: Investment.name, schema: InvestmentSchema },
      { name: FineractClientMapping.name, schema: FineractClientMappingSchema },
      { name: SavingsAccount.name, schema: SavingsAccountSchema },
      { name: Payment.name, schema: PaymentSchema },
    ]),
  ],
  providers: [
    ExpansionService,
    StaffAnalyticsService,
    ...ANALYTICS_PROVIDERS,
    StaffRolesService,
    StaffAuthService,
    StaffUserService,
    StaffCustomerDirectoryService,
    StaffDashboardService,
    StaffGlobalSearchService,
  ],
})
export class StaffModule {}
