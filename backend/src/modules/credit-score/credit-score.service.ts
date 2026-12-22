import { Injectable, Optional } from '@nestjs/common';
import { User } from '@modules/users/schemas/user.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { verifiedDebtGroup } from '@modules/loan/loan-debt-group';
import { SystemSetting } from '@modules/system-settings/schemas/system-setting.schema';
import { CreditScoreSummaryDto } from './dto/credit-score-summary.dto';
import { CreditScoreHistory } from './schemas/credit-score-history.schema';
import {
  DEFAULT_P2P_CREDIT_SCORE,
  getCreditBand,
  getMaxLoanAmountForCreditScore,
  normalizeP2pCreditScore,
  P2P_CREDIT_BANDS,
  type P2pCreditBand,
} from './policies/credit-score.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class CreditScoreService {
  constructor(
    @InjectModel(BorrowerProfile.name)
    private readonly profiles: Model<BorrowerProfile>,
    @InjectModel(Loan.name) private readonly loans?: Model<Loan>,
    @Optional()
    @InjectModel(SystemSetting.name)
    private readonly settings?: Model<SystemSetting>,
    @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional()
    @InjectModel(CreditScoreHistory.name)
    private readonly history?: Model<CreditScoreHistory>,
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
  async getHistory(userId: string, limit = 20) {
    if (!this.history) return [];
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 20, 1), 50);
    const records = await this.history
      .find({ borrowerId: userId })
      .sort({ appliedAt: -1, createdAt: -1 })
      .limit(safeLimit)
      .select(
        'id loanId tierId reason previousScore delta requestedDelta newScore appliedAt',
      )
      .lean()
      .exec();
    return records.map((item) => ({
      id: item.id,
      loanId: item.loanId,
      tierId: item.tierId,
      reason: item.reason,
      previousScore: item.previousScore,
      delta: item.delta,
      requestedDelta: item.requestedDelta,
      newScore: item.newScore,
      appliedAt: item.appliedAt,
    }));
  }
  async getActiveBands() {
    const record = this.settings
      ? await this.settings
          .findOne({ section: 'credit-score-limits' })
          .lean()
          .exec()
      : null;
    return this.resolveBands(record?.value?.bands);
  }

  async getCreditProfile(userId: string) {
    const [profile, currentDebtCount, defaultedDebtCount, policyRecord] =
      await Promise.all([
        this.profiles
          .findOne({ userId })
          .select('creditScore debtGroup debtGroupVerificationPending')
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
        this.settings
          ? this.settings
              .findOne({ section: 'credit-score-limits' })
              .lean()
              .exec()
          : Promise.resolve(null),
      ]);
    if (!profile) throw new AppException(ErrorCode.BORROWER_PROFILE_NOT_FOUND);
    const score = normalizeP2pCreditScore(profile.creditScore);
    const bands = this.resolveBands(policyRecord?.value?.bands);
    const band =
      bands.find(
        (candidate) =>
          score >= candidate.minimumScore && score <= candidate.maximumScore,
      ) ?? null;
    const debtGroup = verifiedDebtGroup(profile, currentDebtCount !== 0);
    return {
      score,
      band,
      bands,
      maxLoanAmount: band?.maxLoanAmount ?? 0,
      debtGroup,
      hasDefaultedLoan: Number(defaultedDebtCount) > 0,
      riskDataAvailable: debtGroup !== null,
    };
  }
  async getBorrowingLimit(userId: string) {
    const p = await this.getCreditProfile(userId);
    return {
      creditScore: p.score,
      borrowerMaxPrincipal: p.maxLoanAmount,
      maxLoanAmount: p.maxLoanAmount,
      totalBorrowingLimit: p.band?.totalBorrowingLimit ?? p.maxLoanAmount,
      maxConcurrentLoans: p.band?.maxConcurrentLoans ?? 1,
    };
  }
  async getCreditSummary(
    userId: string,
    { checkSetup = false } = {},
  ): Promise<CreditScoreSummaryDto> {
    const p = await this.getCreditProfile(userId);
    if (!p.band) throw new AppException(ErrorCode.CREDIT_SCORE_INVALID);
    const next = p.bands.find((b) => b.minimumScore > p.score);
    const [user, profile] =
      checkSetup && this.users
        ? await Promise.all([
            this.users
              .findOne({ id: userId })
              .select('ekycStatus')
              .lean()
              .exec(),
            this.profiles
              .findOne({ userId })
              .select('monthlyIncome homeOwnership employmentLengthYears')
              .lean()
              .exec(),
          ])
        : [null, null];
    const needsEkyc = checkSetup && user?.ekycStatus !== 'APPROVED';
    const needsFinancialProfile =
      checkSetup &&
      !(
        Number(profile?.monthlyIncome?.toString()) > 0 &&
        profile?.homeOwnership &&
        profile.employmentLengthYears != null &&
        profile.employmentLengthYears >= 0
      );
    const ready = !needsEkyc && !needsFinancialProfile;
    return {
      needsEkyc,
      needsFinancialProfile,
      score: ready ? p.score : 0,
      minScore: Math.min(...p.bands.map((band) => band.minimumScore)),
      maxScore: Math.max(...p.bands.map((band) => band.maximumScore)),
      rating: p.band.rating,
      ratingLabel: p.band.ratingLabel,
      maxLoanAmount: ready ? p.band.maxLoanAmount : 0,
      totalBorrowingLimit: ready ? p.band.totalBorrowingLimit : 0,
      maxConcurrentLoans: p.band.maxConcurrentLoans,
      currency: 'VND',
      debtGroup: p.debtGroup,
      hasDefaultedLoan: p.hasDefaultedLoan,
      eligibleForNewLoan:
        ready &&
        p.riskDataAvailable &&
        !p.hasDefaultedLoan &&
        p.band.maxLoanAmount > 0 &&
        p.debtGroup != null &&
        p.debtGroup < 3,
      bands: p.bands.map(
        ({
          minimumScore,
          maximumScore,
          rating,
          ratingLabel,
          maxLoanAmount,
          totalBorrowingLimit,
          maxConcurrentLoans,
        }) => ({
          minimumScore,
          maximumScore,
          rating,
          ratingLabel,
          maxLoanAmount,
          totalBorrowingLimit,
          maxConcurrentLoans,
        }),
      ),
      ...(ready && next
        ? {
            nextBand: {
              minimumScore: next.minimumScore,
              pointsRequired: next.minimumScore - p.score,
              maxLoanAmount: next.maxLoanAmount,
              totalBorrowingLimit: next.totalBorrowingLimit,
            },
          }
        : {}),
    };
  }

  private resolveBands(value: unknown): readonly P2pCreditBand[] {
    if (!Array.isArray(value) || value.length !== P2P_CREDIT_BANDS.length) {
      return P2P_CREDIT_BANDS;
    }
    const bands = value as P2pCreditBand[];
    if (
      bands.some(
        (band) =>
          !Number.isInteger(band.minimumScore) ||
          !Number.isInteger(band.maximumScore) ||
          band.minimumScore > band.maximumScore ||
          !Number.isFinite(band.maxLoanAmount) ||
          !Number.isFinite(band.totalBorrowingLimit) ||
          !Number.isInteger(band.maxConcurrentLoans) ||
          band.maxLoanAmount < 0 ||
          band.totalBorrowingLimit < 0 ||
          band.maxConcurrentLoans < 0,
      )
    ) {
      return P2P_CREDIT_BANDS;
    }
    const sorted = [...bands].sort((a, b) => a.minimumScore - b.minimumScore);
    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].minimumScore <= sorted[index - 1].maximumScore) {
        return P2P_CREDIT_BANDS;
      }
    }
    return bands;
  }
}
