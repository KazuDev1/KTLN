import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { CreditScoreSummaryDto } from './dto/credit-score-summary.dto';
import {
  DEFAULT_P2P_CREDIT_SCORE,
  getCreditBand,
  getMaxLoanAmountForCreditScore,
  normalizeP2pCreditScore,
  P2P_CREDIT_BANDS,
  P2P_CREDIT_SCORE_MAX,
  P2P_CREDIT_SCORE_MIN,
} from './policies/credit-score.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class CreditScoreService {
  constructor(
    @InjectModel(BorrowerProfile.name)
    private readonly profiles: Model<BorrowerProfile>,
    @InjectModel(Loan.name) private readonly loans?: Model<Loan>,
  ) {}
  getDefaultScore() {
    return DEFAULT_P2P_CREDIT_SCORE;
  }
  getBand(score: number | null | undefined) {
    return getCreditBand(score);
  }
  getMaxLoanAmount(score: number | null | undefined) {
    return getMaxLoanAmountForCreditScore(score);
  }
  async getCreditProfile(userId: string) {
    const [profile, currentDebtCount, defaultedDebtCount] = await Promise.all([
      this.profiles
        .findOne({ userId })
        .select('creditScore debtGroup')
        .lean()
        .exec(),
      this.loans
        ? this.loans
            .countDocuments({
              borrowerId: userId,
              status: { $in: ['ACTIVE', 'OVERDUE'] },
            })
            .exec()
        : Promise.resolve(0),
      this.loans
        ? this.loans
            .countDocuments({
              borrowerId: userId,
              repaymentStatus: 'DEFAULTED',
              status: { $in: ['ACTIVE', 'OVERDUE'] },
            })
            .exec()
        : Promise.resolve(0),
    ]);
    if (!profile) throw new AppException(ErrorCode.BORROWER_PROFILE_NOT_FOUND);
    const score = normalizeP2pCreditScore(profile.creditScore);
    const band = getCreditBand(score);
    const hasCurrentDebt = Number(currentDebtCount) > 0;
    const debtGroup = profile.debtGroup ?? (hasCurrentDebt ? null : 1);
    return {
      score,
      band,
      maxLoanAmount: band?.maxLoanAmount ?? 0,
      debtGroup,
      hasDefaultedLoan: Number(defaultedDebtCount) > 0,
      riskDataAvailable: !hasCurrentDebt || profile.debtGroup != null,
    };
  }
  async getBorrowingLimit(userId: string) {
    const p = await this.getCreditProfile(userId);
    return {
      creditScore: p.score,
      borrowerMaxPrincipal: p.maxLoanAmount,
      maxLoanAmount: p.maxLoanAmount,
    };
  }
  async getCreditSummary(userId: string): Promise<CreditScoreSummaryDto> {
    const p = await this.getCreditProfile(userId);
    if (!p.band) throw new AppException(ErrorCode.CREDIT_SCORE_INVALID);
    const next = P2P_CREDIT_BANDS.find((b) => b.minimumScore > p.score);
    return {
      score: p.score,
      minScore: P2P_CREDIT_SCORE_MIN,
      maxScore: P2P_CREDIT_SCORE_MAX,
      rating: p.band.rating,
      ratingLabel: p.band.ratingLabel,
      maxLoanAmount: p.band.maxLoanAmount,
      currency: 'VND',
      debtGroup: p.debtGroup,
      hasDefaultedLoan: p.hasDefaultedLoan,
      eligibleForNewLoan:
        p.riskDataAvailable &&
        !p.hasDefaultedLoan &&
        p.band.maxLoanAmount > 0 &&
        (p.debtGroup ?? 1) < 3,
      bands: P2P_CREDIT_BANDS.map(
        ({
          minimumScore,
          maximumScore,
          rating,
          ratingLabel,
          maxLoanAmount,
        }) => ({
          minimumScore,
          maximumScore,
          rating,
          ratingLabel,
          maxLoanAmount,
        }),
      ),
      ...(next
        ? {
            nextBand: {
              minimumScore: next.minimumScore,
              pointsRequired: next.minimumScore - p.score,
              maxLoanAmount: next.maxLoanAmount,
            },
          }
        : {}),
    };
  }
}
