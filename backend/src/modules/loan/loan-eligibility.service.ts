import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { toDecimal128 } from '@common/utils/decimal.util';
import type { FineractLoanProduct } from '@integrations/integration.types';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { CreateLoanDto } from './dto/create-loan.dto';
import { LoanEligibilityResponse } from './dto/loan-eligibility.dto';
import { LoanProductResponse } from './dto/loan-product.dto';
import { isValidDebtGroup } from './loan-debt-group';
import { deriveExpectedDisbursementDate } from './loan-disbursement.policy';
import { purposeCategoryForLoanProduct } from './loan-purpose.policy';
import {
  isMonthlyInterestFrequency,
  isMonthlyRepaymentFrequency,
  repaymentProduct,
} from './loan-schedule-input';
@Injectable()
export class LoanEligibilityService {
  constructor(
    private readonly creditScore: CreditScoreService,
    @Inject(BorrowingCapacityService)
    @Optional()
    private readonly borrowingCapacity: BorrowingCapacityService | undefined,
    private readonly fineract: FineractService,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async getEffectiveBorrowingLimit(
    borrowerId: string,
    product: FineractLoanProduct,
  ) {
    if (product.minPrincipal == null || product.maxPrincipal == null) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    const creditProfile = await this.creditScore.getCreditProfile(borrowerId);
    if (!creditProfile.band)
      throw new AppException(ErrorCode.CREDIT_SCORE_INVALID);
    const capacity =
      await this.borrowingCapacity?.getBorrowingCapacity(borrowerId);
    const availableBorrowingLimit =
      !creditProfile.riskDataAvailable || capacity?.canBorrow === false
        ? 0
        : (capacity?.availableBorrowingLimit ?? creditProfile.maxLoanAmount);
    const effectiveMaxPrincipal = Math.min(
      product.maxPrincipal,
      creditProfile.maxLoanAmount,
      availableBorrowingLimit,
    );

    return {
      creditScore: creditProfile.score,
      borrowerMinPrincipal: product.minPrincipal,
      borrowerMaxPrincipal: creditProfile.maxLoanAmount,
      availableBorrowingLimit,
      activeLoanCount: capacity?.activeLoanCount ?? 0,
      maxConcurrentLoans:
        capacity?.maxConcurrentLoans ?? Number.MAX_SAFE_INTEGER,
      effectiveMinPrincipal: product.minPrincipal,
      effectiveMaxPrincipal,
      eligibleForProduct: product.minPrincipal <= effectiveMaxPrincipal,
    };
  }

  async validateLoanInput(
    borrowerId: string,
    input: CreateLoanDto,
  ): Promise<{
    product: FineractLoanProduct;
    loanData: Record<string, any>;
  }> {
    const expectedDisbursementDate = deriveExpectedDisbursementDate();
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        message: 'Borrower is not eligible for a loan',
        details: { reasons: eligibility.reasons },
      });
    }

    const products = (await this.fineract.listLoanProducts()).map((p) =>
      repaymentProduct(p),
    );
    const product = products.find(
      (p) => String(p.id) === String(input.loanProductId),
    );
    if (!product || product.status !== 'loanProduct.active') {
      throw new AppException(ErrorCode.PRODUCT_UNAVAILABLE, {
        message: 'Loan product not found or inactive',
      });
    }

    const purposeCategory = purposeCategoryForLoanProduct(product.shortName);
    if (!purposeCategory) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_PURPOSE_UNMAPPED, {
        details: { productShortName: product.shortName },
      });
    }

    const effectiveLimit = await this.getEffectiveBorrowingLimit(
      borrowerId,
      product,
    );
    if (effectiveLimit.activeLoanCount >= effectiveLimit.maxConcurrentLoans) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Bạn đã đạt số lượng khoản vay tối đa được phép.',
      });
    }
    if (input.amount > effectiveLimit.borrowerMaxPrincipal) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Số tiền vay vượt hạn mức tối đa cho mỗi khoản vay.',
        details: {
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          effectiveLimit: effectiveLimit.borrowerMaxPrincipal,
        },
      });
    }
    if (input.amount > effectiveLimit.availableBorrowingLimit) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: `Hạn mức vay khả dụng hiện tại của bạn là ${effectiveLimit.availableBorrowingLimit.toLocaleString('vi-VN')} ₫.`,
        details: {
          availableBorrowingLimit: effectiveLimit.availableBorrowingLimit,
        },
      });
    }
    if (
      !effectiveLimit.eligibleForProduct ||
      input.amount < effectiveLimit.effectiveMinPrincipal ||
      input.amount > effectiveLimit.effectiveMaxPrincipal
    ) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        details: {
          requestedAmount: input.amount,
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          productLimit: product.maxPrincipal!,
          effectiveLimit: effectiveLimit.effectiveMaxPrincipal,
        },
      });
    }

    const principalStep = Number(
      product.inMultiplesOf ?? product.currency?.inMultiplesOf ?? 1,
    );
    if (!Number.isInteger(principalStep) || principalStep <= 0) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }
    if (input.amount % principalStep !== 0) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_NOT_MULTIPLE, {
        details: {
          requestedAmount: input.amount,
          step: principalStep,
        },
      });
    }

    if (
      product.minInterestRatePerPeriod == null ||
      product.maxInterestRatePerPeriod == null ||
      product.interestRatePerPeriod < product.minInterestRatePerPeriod ||
      product.interestRatePerPeriod > product.maxInterestRatePerPeriod
    ) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    if (
      input.requestedInterestRate < product.minInterestRatePerPeriod ||
      input.requestedInterestRate > product.maxInterestRatePerPeriod
    ) {
      throw new AppException(ErrorCode.LOAN_INTEREST_RATE_OUT_OF_RANGE);
    }

    if (!isMonthlyRepaymentFrequency(product)) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    if (input.termMonths % product.repaymentEvery !== 0) {
      throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
        message: 'Loan term is not a valid multiple of the repayment frequency',
      });
    }

    const expectedNumberOfRepayments =
      input.termMonths / product.repaymentEvery;

    if (
      product.minNumberOfRepayments == null ||
      product.maxNumberOfRepayments == null ||
      expectedNumberOfRepayments < product.minNumberOfRepayments ||
      expectedNumberOfRepayments > product.maxNumberOfRepayments
    ) {
      throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
        message: 'Loan term is outside allowed limits',
      });
    }

    if (input.receivingAccountId) {
      const client = await this.fineract.findClient(borrowerId);
      if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);

      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        input.receivingAccountId,
      );
      if (!ownsAccount)
        throw new AppException(ErrorCode.LOAN_RECEIVING_ACCOUNT_INVALID);
    }

    const amount = toDecimal128(input.amount);

    let annualRate = input.requestedInterestRate;
    if (isMonthlyInterestFrequency(product)) {
      annualRate = Number((annualRate * 12).toFixed(4));
    }

    return {
      product,
      loanData: {
        amount,
        annualInterestRate: toDecimal128(annualRate, 4),
        borrowerId,
        // The category is owned by the selected product. Keep accepting the
        // legacy client field for compatibility, but never trust its value.
        loanIntent: purposeCategory,
        outstandingPrincipal: amount,
        purpose: input.purpose?.trim() || '',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        contractFlowVersion: 2,
        termMonths: input.termMonths,
        loanProductId: input.loanProductId,
        expectedDisbursementDate,
        receivingAccountId: input.receivingAccountId,
        acceptedInterestRatePerPeriod: toDecimal128(
          input.requestedInterestRate,
          4,
        ),
        productInterestRateFrequencyType:
          product.interestRateFrequencyType?.code ?? '',
        productAmortizationType: product.amortizationType?.code ?? '',
        productInterestType: product.interestType?.code ?? '',
        productRepaymentEvery: product.repaymentEvery,
        productRepaymentFrequencyType: product.repaymentFrequencyType.code,
        expectedNumberOfRepayments,
        repaymentType:
          expectedNumberOfRepayments === 1 ? 'BULLET' : 'INSTALLMENT',
        draftCreationFingerprint: input.previewFingerprint ?? null,
      },
    };
  }

  async checkEligibility(borrowerId: string): Promise<LoanEligibilityResponse> {
    const reasons: string[] = [];

    const user = await this.users
      .findOne({ id: borrowerId })
      .select('+transactionPinHash')
      .lean()
      .exec();
    if (!user) {
      throw new AppException(ErrorCode.USER_NOT_FOUND);
    }

    if (!user.roles.includes('BORROWER')) {
      reasons.push('NOT_BORROWER');
    }

    if (user.status !== 'ACTIVE') {
      reasons.push('ACCOUNT_NOT_ACTIVE');
    }

    if (user.ekycStatus !== 'APPROVED') {
      reasons.push('EKYC_NOT_VERIFIED');
    }

    if (!user.transactionPinHash) {
      reasons.push('TRANSACTION_PIN_NOT_CONFIGURED');
    }

    const creditProfile = await this.creditScore
      .getCreditProfile(borrowerId)
      .catch((error) => {
        if (
          error instanceof AppException &&
          error.code === ErrorCode.BORROWER_PROFILE_NOT_FOUND
        )
          return null;
        throw error;
      });
    if (!creditProfile) {
      reasons.push('RISK_DATA_UNAVAILABLE', 'CREDIT_SCORE_INVALID');
    } else {
      if (creditProfile.hasDefaultedLoan) reasons.push('DEFAULTED_LOAN');
      if (
        !creditProfile.riskDataAvailable ||
        !isValidDebtGroup(creditProfile.debtGroup)
      )
        reasons.push('RISK_DATA_UNAVAILABLE');
      else if (creditProfile.debtGroup >= 3) reasons.push('SEVERE_DELINQUENCY');
      if (!creditProfile.band) reasons.push('CREDIT_SCORE_INVALID');
      else if (creditProfile.maxLoanAmount <= 0)
        reasons.push('CREDIT_SCORE_INSUFFICIENT');
    }
    const capacity = creditProfile
      ? await this.borrowingCapacity?.getBorrowingCapacity(borrowerId)
      : undefined;
    if (
      capacity?.blockedReason === 'RISK_DATA_UNAVAILABLE' &&
      !reasons.includes('RISK_DATA_UNAVAILABLE')
    )
      reasons.push('RISK_DATA_UNAVAILABLE');
    return {
      eligible: reasons.length === 0,
      reasons,
      ...(capacity ?? {}),
    };
  }

  async listProducts(borrowerId: string): Promise<LoanProductResponse[]> {
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      // Return empty products if borrower is not eligible.
      // This protects the backend from exposing financial configs to ineligible users.
      return [];
    }

    const creditProfile = await this.creditScore.getCreditProfile(borrowerId);
    if (!creditProfile.band || !creditProfile.riskDataAvailable) return [];
    const capacity =
      await this.borrowingCapacity?.getBorrowingCapacity(borrowerId);

    const fineractProducts = (await this.fineract.listLoanProducts()).map((p) =>
      repaymentProduct(p),
    );
    return fineractProducts
      .filter(
        (p) =>
          p.status === 'loanProduct.active' &&
          p.minPrincipal != null &&
          p.maxPrincipal != null,
      )
      .map((p) => {
        const purposeCategory = purposeCategoryForLoanProduct(p.shortName);
        const effectiveMinPrincipal = p.minPrincipal!;
        const effectiveMaxPrincipal = Math.min(
          p.maxPrincipal!,
          creditProfile.maxLoanAmount,
          capacity?.availableBorrowingLimit ?? creditProfile.maxLoanAmount,
        );
        const productMaxPrincipal =
          capacity?.canBorrow === false ? 0 : effectiveMaxPrincipal;
        const configuredPrincipalStep = Number(
          p.inMultiplesOf ?? p.currency?.inMultiplesOf ?? 1,
        );
        const principalStep =
          Number.isInteger(configuredPrincipalStep) &&
          configuredPrincipalStep > 0
            ? configuredPrincipalStep
            : 1;
        return {
          id: p.id,
          name: p.name,
          shortName: p.shortName,
          purposeCategory,
          // `loanIntent` is the canonical field consumed by newer clients;
          // retain `purposeCategory` above for clients from the first UX hotfix.
          loanIntent: purposeCategory,
          description: p.description,
          currency: p.currency,
          principal: {
            default: p.principal,
            min: p.minPrincipal,
            max: p.maxPrincipal,
          },
          minPrincipal: p.minPrincipal!,
          maxPrincipal: p.maxPrincipal!,
          borrowerMinPrincipal: p.minPrincipal!,
          borrowerMaxPrincipal: creditProfile.maxLoanAmount,
          effectiveMinPrincipal,
          effectiveMaxPrincipal: productMaxPrincipal,
          eligibleForProduct: effectiveMinPrincipal <= productMaxPrincipal,
          term: {
            default: p.numberOfRepayments,
            min: p.minNumberOfRepayments,
            max: p.maxNumberOfRepayments,
          },
          termFrequencyType: p.repaymentFrequencyType.value,
          interest: {
            default: p.interestRatePerPeriod,
            min: p.minInterestRatePerPeriod,
            max: p.maxInterestRatePerPeriod,
          },
          applicationConstraints: {
            principal: {
              min: effectiveMinPrincipal,
              max: effectiveMaxPrincipal,
              step: principalStep,
              integer: true,
              currency: p.currency.code,
            },
            term: {
              minMonths: (p.minNumberOfRepayments ?? 1) * p.repaymentEvery,
              maxMonths:
                (p.maxNumberOfRepayments ?? p.numberOfRepayments) *
                p.repaymentEvery,
              stepMonths: p.repaymentEvery,
            },
            requestedInterestRate: {
              min: p.minInterestRatePerPeriod,
              max: p.maxInterestRatePerPeriod,
              decimalPlaces: 2,
              unit: p.interestRateFrequencyType.code,
              step: 0.01,
            },
          },
          interestFrequencyType: p.interestRateFrequencyType.value,
          amortizationType: p.amortizationType.value,
          interestType: p.interestType.value,
        };
      });
  }

  async listInvestmentProducts() {
    const fineractProducts = await this.fineract.listLoanProducts();

    return fineractProducts
      .filter((product) => product.status === 'loanProduct.active')
      .map((product) => ({
        id: product.id,
        loanIntent: purposeCategoryForLoanProduct(product.shortName),
        name: product.name,
        shortName: product.shortName,
      }));
  }
}
