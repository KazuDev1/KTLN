import { applicationConsentFilter } from '../loan/application-consent';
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

  async getDashboardSummary(
    days: 7 | 30 = 30,
  ): Promise<StaffDashboardResponseDto> {
    const end = new Date();
    end.setUTCHours(0, 0, 0, 0);
    end.setUTCDate(end.getUTCDate() + 1);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - days);
    const [
      totalBorrowers,
      totalInvestors,
      pendingReviewLoans,
      activeLoans,
      pendingEkyc,
      highRiskLoans,
      rawTrend,
      rawRisk,
      rawStatus,
    ] = await Promise.all([
      this.borrowerModel.countDocuments(),
      this.investorModel.countDocuments(),
      this.loanModel.countDocuments({
        status: 'APPLICATION',
        applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
        $and: [applicationConsentFilter],
        requiresHumanDecision: { $ne: false },
      }),
      this.loanModel.countDocuments({
        status: 'ACTIVE',
      }),
      this.ekycModel.countDocuments({ status: 'SUBMITTED' }),
      this.loanModel.countDocuments({
        aiRiskLevel: {
          $in: ['High', 'Very High', 'HIGH', 'VERY_HIGH', 'CRITICAL'],
        },
        status: 'APPLICATION',
        applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
      }),
      this.loanModel.aggregate<{ _id: string; count: number }>([
        { $match: { createdAt: { $gte: start, $lt: end } } },
        {
          $group: {
            _id: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
              },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      this.loanModel.aggregate<{ _id: string; count: number }>([
        {
          $group: {
            _id: { $ifNull: ['$aiRiskLevel', 'UNSCORED'] },
            count: { $sum: 1 },
          },
        },
      ]),
      this.loanModel.aggregate<{ _id: string; count: number }>([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const riskMap: Record<string, number> = { LOW: 0, MEDIUM: 0, HIGH: 0 };

    for (const item of rawRisk) {
      const level = (item._id || '').toUpperCase();
      if (level === 'UNSCORED') continue;
      if (level.includes('LOW')) {
        riskMap.LOW += item.count;
      } else if (level.includes('MED')) {
        riskMap.MEDIUM += item.count;
      } else if (level.includes('HIGH') || level.includes('CRITICAL')) {
        riskMap.HIGH += item.count;
      }
    }

    const aiRiskDistribution = Object.entries(riskMap).map(
      ([riskLevel, count]) => ({
        riskLevel,
        count,
      }),
    );

    const loanTrend = rawTrend
      .filter((item) => item._id != null && item._id !== '')
      .map((item) => ({
        date: item._id,
        count: item.count,
      }));

    const loanStatusDistribution = rawStatus
      .filter((item) => item._id != null && item._id !== '')
      .map((item) => ({
        status: item._id,
        count: item.count,
      }));

    return {
      totalBorrowers,
      totalInvestors,
      pendingReviewLoans,
      activeLoans,
      lifecycle: Object.fromEntries(
        rawStatus.map((item) => [item._id, item.count]),
      ),
      defaultedLoans: await this.loanModel.countDocuments({
        repaymentStatus: 'DEFAULTED',
        status: { $in: ['ACTIVE', 'OVERDUE'] },
      }),
      attention: {
        pendingReview: pendingReviewLoans,
        pendingEkyc,
        highRisk: highRiskLoans,
      },
      loanTrend,
      aiRiskDistribution,
      loanStatusDistribution,
    };
  }
}
