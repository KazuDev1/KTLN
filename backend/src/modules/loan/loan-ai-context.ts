import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { LoanRiskPredictionInput } from '@integrations/credit-scoring.port';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import type { P2pCreditBand } from '@modules/credit-score/policies/credit-score.policy';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AI_HOME_OWNERSHIP_VALUES } from '../borrower/borrower-risk-profile.constants';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { type AiRecommendationContext } from './ai-recommendation.service';
import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';
import {
  AI_INPUT_POLICY_VERSION,
  aiInputDiagnostic,
  type AiInputDiagnostic,
  type LoanAiInputSnapshot,
} from './loan-ai-input';
import { verifiedDebtGroup } from './loan-debt-group';
import { reviewRating, toReviewNumber } from './loan-review-summary';
import { AI_LOAN_INTENTS } from './loan-risk-prediction.constants';
import { LoanSupportingDocumentService } from './loan-supporting-document.service';
import { Loan } from './schemas/loan.schema';

@Injectable()
export class LoanAiContext {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    private readonly creditScore: CreditScoreService,
    private readonly creditHistory: BorrowerCreditHistoryDerivationService,
    @Optional()
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile> | undefined,
    @Inject(LoanSupportingDocumentService)
    @Optional()
    private readonly supportingDocuments:
      LoanSupportingDocumentService | undefined,
  ) {}

  async buildLoanRiskPredictionInput(
    loan: Loan,
    profile: any,
    borrower: any,
  ): Promise<{
    input: LoanRiskPredictionInput;
    snapshot: LoanAiInputSnapshot;
  }> {
    const monthlyIncome = toReviewNumber(profile?.monthlyIncome);
    const loanAmount = toReviewNumber(loan.amount);
    const annualRate = toReviewNumber(loan.annualInterestRate);
    const age = this.ageFromDateOfBirth(borrower?.dateOfBirth);
    const missingInputs: AiInputDiagnostic[] = [];
    const isBlank = (value: unknown) =>
      value === null || value === undefined || value === '';

    if (age === null) {
      missingInputs.push(
        aiInputDiagnostic(
          'person_age',
          'EKYC_VERIFIED_DOB',
          isBlank(borrower?.dateOfBirth) ? 'missing' : 'invalid',
        ),
      );
    }
    if (monthlyIncome === null || monthlyIncome <= 0) {
      missingInputs.push(
        aiInputDiagnostic(
          'person_income',
          'BORROWER_PROFILE',
          isBlank(profile?.monthlyIncome) ? 'missing' : 'invalid',
        ),
      );
    }
    if (!AI_HOME_OWNERSHIP_VALUES.includes(profile?.homeOwnership)) {
      missingInputs.push(
        aiInputDiagnostic(
          'person_home_ownership',
          'BORROWER_PROFILE',
          isBlank(profile?.homeOwnership) ? 'missing' : 'invalid',
        ),
      );
    }
    const employmentLength = profile?.employmentLengthYears;
    if (isBlank(employmentLength)) {
      missingInputs.push(
        aiInputDiagnostic('person_emp_length', 'BORROWER_PROFILE', 'missing'),
      );
    } else if (
      typeof employmentLength !== 'number' ||
      !Number.isFinite(employmentLength) ||
      employmentLength < 0 ||
      employmentLength > 60
    ) {
      missingInputs.push(
        aiInputDiagnostic('person_emp_length', 'BORROWER_PROFILE', 'invalid'),
      );
    }
    if (!AI_LOAN_INTENTS.includes(loan.loanIntent as any)) {
      missingInputs.push(
        aiInputDiagnostic(
          'loan_intent',
          'LOAN_APPLICATION',
          isBlank(loan.loanIntent) ? 'missing' : 'invalid',
        ),
      );
    }
    if (loanAmount === null || loanAmount <= 0) {
      missingInputs.push(
        aiInputDiagnostic(
          'loan_amnt',
          'LOAN_APPLICATION',
          isBlank(loan.amount) ? 'missing' : 'invalid',
        ),
      );
    }
    if (annualRate === null || annualRate < 0 || annualRate > 100) {
      missingInputs.push(
        aiInputDiagnostic(
          'loan_int_rate',
          'LOAN_APPLICATION',
          isBlank(loan.annualInterestRate) ? 'missing' : 'invalid',
        ),
      );
    }
    const loanPercentIncome =
      monthlyIncome && loanAmount ? loanAmount / (monthlyIncome * 12) : null;
    if (
      loanPercentIncome !== null &&
      (!Number.isFinite(loanPercentIncome) ||
        loanPercentIncome <= 0 ||
        loanPercentIncome > 1)
    ) {
      missingInputs.push(
        aiInputDiagnostic('loan_percent_income', 'DERIVED', 'invalid'),
      );
    }
    if (missingInputs.length > 0) {
      throw new AppException(ErrorCode.LOAN_AI_INPUT_INCOMPLETE, {
        details: {
          // Keep the original field-only shape for older consumers while the
          // structured list gives staff the exact reason and source.
          missingFeatures: missingInputs.map((item) => item.field),
          missingInputs,
        },
      });
    }

    const creditHistory = await this.creditHistory.derive(loan.borrowerId);
    const input: LoanRiskPredictionInput = {
      personAge: age!,
      personIncomeMonthlyVnd: monthlyIncome!,
      personHomeOwnership: profile.homeOwnership,
      personEmploymentLengthYears: profile.employmentLengthYears,
      loanIntent: loan.loanIntent!,
      loanAmountVnd: loanAmount!,
      loanAnnualInterestRate: annualRate,
      loanPercentIncome: loanPercentIncome!,
      priorDefaultOnFile: 'N',
      creditHistoryLengthYears: creditHistory.years,
    };

    return {
      input,
      snapshot: {
        policyVersion: AI_INPUT_POLICY_VERSION,
        capturedAt: new Date(),
        features: {
          person_age: { value: input.personAge, source: 'EKYC_VERIFIED_DOB' },
          person_income: {
            value: input.personIncomeMonthlyVnd,
            source: 'USER_DECLARED',
          },
          person_home_ownership: {
            value: input.personHomeOwnership,
            source: 'USER_DECLARED',
          },
          person_emp_length: {
            value: input.personEmploymentLengthYears,
            source: 'USER_DECLARED',
          },
          loan_intent: { value: input.loanIntent, source: 'LOAN_APPLICATION' },
          loan_amnt: { value: input.loanAmountVnd, source: 'LOAN_FINAL_TERMS' },
          loan_int_rate: {
            value: input.loanAnnualInterestRate,
            source: 'LOAN_FINAL_TERMS',
          },
          cb_person_default_on_file: {
            value: 'N',
            source: 'SYSTEM_ASSUMPTION',
          },
          cb_person_cred_hist_length: {
            value: input.creditHistoryLengthYears,
            source: creditHistory.source,
          },
          loan_percent_income: {
            value: input.loanPercentIncome,
            source: 'RUNTIME_DERIVED',
          },
        },
      },
    };
  }

  private ageFromDateOfBirth(value: unknown): number | null {
    if (!value) return null;
    const dateOfBirth = new Date(String(value));
    if (Number.isNaN(dateOfBirth.getTime())) return null;
    const today = new Date();
    let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
    const hasBirthdayPassed =
      today.getUTCMonth() > dateOfBirth.getUTCMonth() ||
      (today.getUTCMonth() === dateOfBirth.getUTCMonth() &&
        today.getUTCDate() >= dateOfBirth.getUTCDate());
    if (!hasBirthdayPassed) age -= 1;
    return age >= 18 && age <= 100 ? age : null;
  }

  /** Same annuity estimate as the staff recommendation, not a servicing schedule. */
  estimateMonthlyPaymentVnd(
    principal: number,
    annualRatePercent: number | null,
    termMonths: number,
  ): number | null {
    if (!Number.isFinite(principal) || principal <= 0) return null;
    if (!Number.isFinite(termMonths) || termMonths <= 0) return null;
    const rate =
      annualRatePercent !== null &&
      Number.isFinite(annualRatePercent) &&
      annualRatePercent >= 0
        ? annualRatePercent / 100 / 12
        : 0;
    if (rate === 0) {
      return Math.round(principal / termMonths);
    }
    const factor = (1 + rate) ** termMonths;
    if (!Number.isFinite(factor) || factor <= 1) {
      return Math.round(principal / termMonths);
    }
    return Math.round((principal * rate * factor) / (factor - 1));
  }

  private summarizeSupportingDocsPiiFree(docs: unknown[]): string | null {
    if (!Array.isArray(docs) || docs.length === 0) return null;
    let pdfCount = 0;
    let imageCount = 0;
    let otherCount = 0;
    for (const item of docs) {
      const mime = String(
        (item as { mimeType?: unknown })?.mimeType ?? '',
      ).toLowerCase();
      if (mime.includes('pdf')) pdfCount += 1;
      else if (mime.startsWith('image/')) imageCount += 1;
      else otherCount += 1;
    }
    const parts: string[] = [];
    if (pdfCount > 0) parts.push(`${pdfCount} tài liệu PDF`);
    if (imageCount > 0) parts.push(`${imageCount} ảnh chứng từ`);
    if (otherCount > 0) parts.push(`${otherCount} tệp khác`);
    return parts.length > 0 ? parts.join(', ') : null;
  }

  async buildRecommendationContextForLoan(
    loan: any,
    overrides?: {
      probabilityOfDefault?: number;
      riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
      modelScore?: number | null;
      loanAmountVnd?: number;
      termMonths?: number;
      annualInterestRate?: number | null;
      monthlyIncomeVnd?: number;
      loanPercentIncome?: number;
      age?: number;
      employmentLengthYears?: number;
      homeOwnership?: string;
      creditHistoryLengthYears?: number;
      profile?: any;
      borrower?: any;
    },
  ): Promise<AiRecommendationContext> {
    const loanPublicId = String(loan.id ?? loan._id);
    const safeLeanQuery = <T>(queryObj: any, fallback: T): Promise<T> => {
      if (!queryObj || typeof queryObj.exec !== 'function') {
        return Promise.resolve(fallback);
      }
      return Promise.resolve(queryObj.exec()).catch(() => fallback);
    };

    const [
      fetchedProfile,
      fetchedBorrower,
      docs,
      bands,
      otherLoans,
      completedRepaymentCount,
      ekycRecord,
    ] = await Promise.all([
      overrides?.profile
        ? Promise.resolve(overrides.profile)
        : this.borrowerProfiles &&
            typeof this.borrowerProfiles.findOne === 'function'
          ? safeLeanQuery(
              this.borrowerProfiles
                .findOne({ userId: loan.borrowerId })
                .select(
                  'monthlyIncome employmentLengthYears homeOwnership creditScore debtGroup debtGroupVerificationPending',
                )
                .lean?.(),
              null,
            )
          : Promise.resolve(null),
      overrides?.borrower
        ? Promise.resolve(overrides.borrower)
        : this.users && typeof this.users.findOne === 'function'
          ? safeLeanQuery(
              this.users
                .findOne({ id: loan.borrowerId })
                .select('dateOfBirth ekycStatus')
                .lean?.(),
              null,
            )
          : Promise.resolve(null),
      this.supportingDocuments &&
      typeof this.supportingDocuments.listForStaff === 'function'
        ? this.supportingDocuments.listForStaff(loanPublicId).catch(() => [])
        : Promise.resolve([]),
      typeof this.creditScore?.getActiveBands === 'function'
        ? this.creditScore.getActiveBands().catch(() => [] as P2pCreditBand[])
        : Promise.resolve([] as P2pCreditBand[]),
      this.loans && typeof this.loans.find === 'function'
        ? safeLeanQuery<any[]>(
            this.loans
              .find({ borrowerId: loan.borrowerId, id: { $ne: loanPublicId } })
              .select('status stoppedReason amount outstandingPrincipal')
              .lean?.(),
            [],
          )
        : Promise.resolve([]),
      this.payments && typeof this.payments.countDocuments === 'function'
        ? safeLeanQuery<number>(
            this.payments.countDocuments({
              userId: loan.borrowerId,
              type: 'REPAYMENT',
              status: 'COMPLETED',
            }),
            0,
          )
        : Promise.resolve(0),
      this.ekycProfiles && typeof this.ekycProfiles.findOne === 'function'
        ? safeLeanQuery<any>(
            this.ekycProfiles
              .findOne({ userId: loan.borrowerId })
              .select('status')
              .lean?.(),
            null,
          )
        : Promise.resolve(null),
    ]);

    const profile = fetchedProfile;
    const borrower = fetchedBorrower;
    const internalCreditScore = toReviewNumber(profile?.creditScore);
    const matchedBand: P2pCreditBand | null =
      internalCreditScore !== null && Array.isArray(bands)
        ? ((bands as readonly P2pCreditBand[]).find(
            (band) =>
              internalCreditScore >= band.minimumScore &&
              internalCreditScore <= band.maximumScore,
          ) ?? null)
        : null;

    const features = loan.aiInputSnapshot?.features ?? {};
    const featNum = (key: string): number | null => {
      const val = Number(features?.[key]?.value);
      return Number.isFinite(val) ? val : null;
    };
    const featStr = (key: string): string | null => {
      const val = features?.[key]?.value;
      return typeof val === 'string' && val.trim() ? val.trim() : null;
    };

    const loanAmountVnd =
      overrides?.loanAmountVnd ??
      featNum('loan_amnt') ??
      toReviewNumber(loan.amount) ??
      0;
    const termMonths = Number(overrides?.termMonths ?? loan.termMonths ?? 12);
    const monthlyIncomeVnd =
      overrides?.monthlyIncomeVnd ??
      featNum('person_income') ??
      toReviewNumber(profile?.monthlyIncome) ??
      0;
    const annualRate =
      overrides?.annualInterestRate !== undefined
        ? overrides.annualInterestRate
        : (featNum('loan_int_rate') ?? toReviewNumber(loan.annualInterestRate));
    const derivedPercentIncome =
      monthlyIncomeVnd > 0 ? loanAmountVnd / (monthlyIncomeVnd * 12) : 0;

    const estimatedMonthlyPaymentVnd = this.estimateMonthlyPaymentVnd(
      loanAmountVnd,
      annualRate,
      termMonths,
    );
    const monthlyDtiPercent =
      estimatedMonthlyPaymentVnd !== null && monthlyIncomeVnd > 0
        ? (estimatedMonthlyPaymentVnd / monthlyIncomeVnd) * 100
        : null;

    let activeLoanCount = 0;
    let existingOutstandingPrincipalVnd = 0;
    let completedLoanCount = 0;
    let overdueOrDefaultedLoanCount = 0;
    let rejectedLoanCount = 0;

    for (const item of Array.isArray(otherLoans) ? otherLoans : []) {
      const status = String(item?.status ?? '');
      const stoppedReason = String(item?.stoppedReason ?? '');
      if (['FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE'].includes(status)) {
        activeLoanCount += 1;
        const principal =
          toReviewNumber(item?.outstandingPrincipal) ??
          toReviewNumber(item?.amount) ??
          0;
        existingOutstandingPrincipalVnd += Math.max(0, principal);
      }
      if (status === 'COMPLETED') {
        completedLoanCount += 1;
      }
      if (
        status === 'OVERDUE' ||
        (status === 'STOPPED' && stoppedReason === 'DEFAULTED')
      ) {
        overdueOrDefaultedLoanCount += 1;
      }
      if (status === 'STOPPED' && stoppedReason === 'REJECTED') {
        rejectedLoanCount += 1;
      }
    }

    const ekycVerified =
      ekycRecord?.status === 'VERIFIED' || borrower?.ekycStatus === 'VERIFIED'
        ? true
        : ekycRecord || borrower?.ekycStatus
          ? false
          : null;

    const docList = Array.isArray(docs) ? docs : [];

    return {
      probabilityOfDefault: Number(
        overrides?.probabilityOfDefault ?? loan.aiProbabilityOfDefault ?? 0,
      ),
      riskLevel: (overrides?.riskLevel ?? loan.aiRiskLevel ?? 'MEDIUM') as
        'LOW' | 'MEDIUM' | 'HIGH',
      modelScore:
        overrides?.modelScore !== undefined
          ? overrides.modelScore
          : (loan.aiRiskScore ?? null),
      loanAmountVnd,
      termMonths,
      annualInterestRate: annualRate,
      purpose: loan.purpose ?? null,
      monthlyIncomeVnd,
      loanPercentIncome:
        overrides?.loanPercentIncome ??
        featNum('loan_percent_income') ??
        derivedPercentIncome,
      age:
        overrides?.age ??
        featNum('person_age') ??
        this.ageFromDateOfBirth(borrower?.dateOfBirth) ??
        25,
      employmentLengthYears:
        overrides?.employmentLengthYears ??
        featNum('person_emp_length') ??
        Number(profile?.employmentLengthYears ?? 0),
      homeOwnership:
        overrides?.homeOwnership ??
        featStr('person_home_ownership') ??
        String(profile?.homeOwnership ?? 'OTHER'),
      creditHistoryLengthYears:
        overrides?.creditHistoryLengthYears ??
        featNum('cb_person_cred_hist_length') ??
        0,
      internalCreditScore,
      creditRating:
        matchedBand?.rating ?? reviewRating(internalCreditScore, bands),
      debtGroup: verifiedDebtGroup(profile),
      supportingDocumentCount: docList.length,
      supportingDocumentSummary: this.summarizeSupportingDocsPiiFree(docList),
      estimatedMonthlyPaymentVnd,
      monthlyDtiPercent,
      activeLoanCount,
      existingOutstandingPrincipalVnd,
      completedLoanCount,
      overdueOrDefaultedLoanCount,
      rejectedLoanCount,
      completedRepaymentCount: Number(completedRepaymentCount ?? 0),
      maxPerLoanLimitVnd: matchedBand
        ? toReviewNumber(matchedBand.maxLoanAmount)
        : null,
      totalBorrowingLimitVnd: matchedBand
        ? toReviewNumber(matchedBand.totalBorrowingLimit)
        : null,
      ekycVerified,
    };
  }
}
