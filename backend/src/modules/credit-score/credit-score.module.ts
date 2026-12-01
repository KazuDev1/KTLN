import { Module } from '@nestjs/common';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
} from '@modules/borrower/schemas/borrower-profile.schema';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { CreditScoreController } from './credit-score.controller';
import { CreditScoreService } from './credit-score.service';
import { OverdueCreditScoreService } from './overdue-credit-score.service';
import {
  CreditScoreHistory,
  CreditScoreHistorySchema,
} from './schemas/credit-score-history.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from '@modules/system-settings/schemas/system-setting.schema';
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: CreditScoreHistory.name, schema: CreditScoreHistorySchema },
      { name: SystemSetting.name, schema: SystemSettingSchema },
    ]),
  ],
  controllers: [CreditScoreController],
  providers: [CreditScoreService, OverdueCreditScoreService],
  exports: [CreditScoreService, OverdueCreditScoreService],
})
export class CreditScoreModule {}
