import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '@modules/investor/schemas/investor-profile.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { StaffDashboardResponseDto } from './dto/staff-dashboard.dto';

@Injectable()
export class StaffDashboardService {
  constructor(
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerModel: Model<BorrowerProfile>,
    @InjectModel(InvestorProfile.name)
    private readonly investorModel: Model<InvestorProfile>,
    @InjectModel(EkycProfile.name)
    private readonly ekycModel: Model<EkycProfile>,
    @InjectModel(Loan.name)
    private readonly loanModel: Model<Loan>,
  ) {}

  async getDashboardSummary(): Promise<StaffDashboardResponseDto> {
    const [
      totalBorrowers,
      totalInvestors,
      pendingReviewLoans,
      activeLoans,
      pendingEkyc,
      highRiskLoans,
    ] = await Promise.all([
      this.borrowerModel.countDocuments(),
      this.investorModel.countDocuments(),
      this.loanModel.countDocuments({
        status: { $in: ['SUBMITTED', 'CREDIT_ASSESSMENT'] },
      }),
      this.loanModel.countDocuments({
        status: { $in: ['ACTIVE', 'APPROVED', 'FUNDING'] },
      }),
      this.ekycModel.countDocuments({ status: 'PENDING' }),
      this.loanModel.countDocuments({
        aiRiskLevel: { $in: ['High', 'Very High', 'HIGH', 'VERY_HIGH'] },
        status: { $in: ['SUBMITTED', 'CREDIT_ASSESSMENT'] },
      }),
    ]);

    return {
      totalBorrowers,
      totalInvestors,
      pendingReviewLoans,
      activeLoans,
      attention: {
        pendingReview: pendingReviewLoans,
        pendingEkyc,
        highRisk: highRiskLoans,
      },
    };
  }
}
