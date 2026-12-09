import { P2P_CREDIT_BANDS } from '@modules/credit-score/policies/credit-score.policy';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { LoanService, calculateActualOutstandingPrincipal } from './loan.service';

describe('Fineract principal-only repayment breakdown', () => {
  const service = Object.create(LoanService.prototype) as any;
  it('accepts omitted zero interest only when all explicit portions reconcile', () => {
    expect(service.extractRepaymentBreakdown({ id: 203, amount: 22000000, principalPortion: 22000000 })).toMatchObject({ principal: 22000000, interest: 0, amount: 22000000 });
  });
  it('requires interest evidence when principal does not explain the amount', () => {
    expect(service.extractRepaymentBreakdown({ id: 203, amount: 22000100, principalPortion: 22000000 })).toBeNull();
    expect(service.extractRepaymentBreakdown({ id: 203, amount: 22000000 })).toBeNull();
  });
});
import { toDecimal128 } from '@common/utils/decimal.util';
import { ReducingBalanceService } from './reducing-balance.service';
import { Loan } from './schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
  InternalServerErrorException,
} from '@nestjs/common';
import { FineractService } from '@modules/fineract/fineract.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { CREDIT_SCORING_PORT } from '@integrations/credit-scoring.port';
import { NotificationService } from '@modules/notification/notification.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { AppException } from '@common/exceptions/app.exception';
import { Types } from 'mongoose';
import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { PlatformFeeSettlementService } from './platform-fee-settlement.service';
import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';
import { DEFAULT_EARLY_SETTLEMENT_POLICY } from './early-settlement.policy';

describe('LoanService', () => {
  let service: LoanService;
  let userModel: any;
  let profileModel: any;
  let fineractService: any;
  let loanModel: any;
  let creditScoringPort: any;
  let contractModel: any;
  let auditLogsModel: any;
  let notificationService: any;
  let paymentModel: any;
  let creditScoreService: any;
  let creditHistoryService: any;
  let staffUserModel: any;
  let bankingService: any;
  let financialMovementsService: any;
  let platformFeeSettlementService: any;

  beforeEach(async () => {
    userModel = {
      find: jest.fn().mockReturnThis(),
      findOne: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };

    profileModel = {
      find: jest.fn().mockReturnThis(),
      findOne: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn(),
      create: jest
        .fn()
        .mockImplementation((data) =>
          Promise.resolve({ ...data, save: jest.fn().mockResolvedValue(true) }),
        ),
    };

    fineractService = {
      calculateLoanSchedule: jest.fn(),
      listLoanProducts: jest.fn(),
      approveLoan: jest.fn(),
      disburseLoan: jest.fn(),
      listLoanTransactions: jest.fn().mockResolvedValue([]),
      getSavingsAccount: jest.fn().mockResolvedValue({
        active: true,
        clientId: '100',
        currencyCode: 'VND',
        id: 'acc-1',
        status: 'ACTIVE',
      }),
      getSettlementSavingsAccountId: jest.fn().mockReturnValue('settlement-1'),
      getLoan: jest.fn().mockResolvedValue(null),
    };

    bankingService = {
      getDefaultBankAccount: jest.fn().mockResolvedValue({
        id: 'acc-1',
        status: 'ACTIVE',
      }),
    };
    financialMovementsService = {
      createPending: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      execute: jest.fn().mockResolvedValue({ completed: true }),
    };
    platformFeeSettlementService = {
      settle: jest.fn().mockResolvedValue(undefined),
    };

    loanModel = {
      create: jest.fn(),
      find: jest.fn().mockReturnThis(),
      findOne: jest.fn().mockReturnThis(),
      findOneAndUpdate: jest.fn().mockReturnThis(),
      exec: jest.fn(),
      countDocuments: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      findByIdAndUpdate: jest.fn(),
    };

    creditScoringPort = {
      scoreLoan: jest.fn(),
    };

    contractModel = {
      findOne: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    };

    auditLogsModel = {
      create: jest.fn(),
    };

    notificationService = {
      create: jest.fn().mockResolvedValue(true),
    };

    paymentModel = {
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
      findOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      create: jest
        .fn()
        .mockImplementation((data) =>
          Promise.resolve({ ...data, save: jest.fn().mockResolvedValue(true) }),
        ),
    };
    creditScoreService = {
      getActiveBands: jest.fn().mockResolvedValue(P2P_CREDIT_BANDS),
      getCreditProfile: jest.fn(async (userId: string) => {
        const profile = await profileModel.findOne({ userId }).lean().exec();
        const score = profile?.creditScore ?? 500;
        const band =
          score >= 403 && score <= 706 && score !== 402 && score !== 707
            ? {
                maxLoanAmount:
                  score >= 645
                    ? 200000000
                    : score >= 606
                      ? 150000000
                      : score >= 572
                        ? 100000000
                        : score >= 545
                          ? 50000000
                          : score >= 480
                            ? 20000000
                            : score >= 455
                              ? 5000000
                              : 0,
              }
            : null;
        return {
          score,
          band,
          maxLoanAmount: band?.maxLoanAmount ?? 0,
          debtGroup: profile?.debtGroup ?? null,
        };
      }),
    };
    creditHistoryService = {
      derive: jest.fn().mockResolvedValue({
        source: 'MODEL_MINIMUM_FALLBACK',
        years: 2,
      }),
    };
    staffUserModel = {
      findOne: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoanService,
        { provide: getModelToken(Loan.name), useValue: loanModel },
        { provide: getModelToken(User.name), useValue: userModel },
        {
          provide: getModelToken(BorrowerProfile.name),
          useValue: profileModel,
        },
        {
          provide: getModelToken(AuditLog.name),
          useValue: auditLogsModel,
        },
        { provide: getModelToken(Contract.name), useValue: contractModel },
        { provide: getModelToken(Payment.name), useValue: paymentModel },
        { provide: CREDIT_SCORING_PORT, useValue: creditScoringPort },
        { provide: ReducingBalanceService, useValue: {} },
        { provide: FineractService, useValue: fineractService },
        { provide: NotificationService, useValue: notificationService },
        { provide: CreditScoreService, useValue: creditScoreService },
        {
          provide: BorrowerCreditHistoryDerivationService,
          useValue: creditHistoryService,
        },
        { provide: getModelToken(StaffUser.name), useValue: staffUserModel },
        { provide: BankingService, useValue: bankingService },
        {
          provide: FinancialMovementService,
          useValue: financialMovementsService,
        },
        {
          provide: PlatformFeeSettlementService,
          useValue: platformFeeSettlementService,
        },
      ],
    }).compile();

    service = module.get<LoanService>(LoanService);
  });

  const baseUser = {
    id: 'user-1',
    roles: ['BORROWER'],
    status: 'ACTIVE',
    ekycStatus: 'APPROVED',
    transactionPinHash: 'hashed-pin',
  };

  const baseProfile = {
    userId: 'user-1',
    debtGroup: 1,
    creditScore: 500, // default FAIR score
  };

  it('keeps actual principal unchanged when no principal was paid', () => {
    expect(calculateActualOutstandingPrincipal(10_000_000, 0)).toBe(10_000_000);
    expect(calculateActualOutstandingPrincipal(10_000_000, 2_500_000)).toBe(7_500_000);
  });

  it('builds a one-time default debt snapshot from provider balances', () => {
    const snapshot = (service as any).buildDefaultDebtSnapshot(
      {
        summary: { principalOutstanding: 10_000_000 },
        repaymentSchedule: {
          periods: [{
            interestDue: 120_000,
            interestPaid: 0,
            feeChargesDue: 5_000,
            feeChargesPaid: 1_000,
            penaltyChargesDue: 1_482,
            penaltyChargesPaid: 0,
          }, {
            dueDate: [2026, 6, 1],
            interestDue: 700_000,
            interestPaid: 0,
            feeChargesDue: 9_000,
            feeChargesPaid: 0,
            penaltyChargesDue: 0,
            penaltyChargesPaid: 0,
          }],
        },
      },
      {
        config: { revision: 7 },
        remainingOverdueCharges: 1_482,
        installments: [{ lateInterestOnUnpaidInterest: 98 }],
      },
      new Date('2026-05-01T00:00:00.000Z'),
    );
    expect(snapshot).toMatchObject({
      principalOutstanding: 10_000_000,
      normalInterestOutstanding: 120_000,
      overdueInterestOutstanding: 98,
      penaltyOutstanding: 1_384,
      unpaidFees: 4_000,
      interestOutstanding: 120_000,
      accumulatedPenaltyUntilDefault: 1_482,
      feeOutstanding: 4_000,
      totalOutstanding: 10_125_482,
      totalDebtAtDefault: 10_125_482,
      dpdAtDefault: 91,
      policyRevision: 7,
    });
  });

  const sampleFineractProduct = {
    id: 99,
    name: 'Sample Fineract Product',
    shortName: 'P2PC',
    description: 'A sample product',
    currency: { code: 'VND', name: 'Vietnamese Dong', decimalPlaces: 0 },
    principal: 10000000,
    minPrincipal: 100000,
    maxPrincipal: 50000000,
    numberOfRepayments: 12,
    minNumberOfRepayments: 6,
    maxNumberOfRepayments: 24,
    repaymentEvery: 1,
    repaymentFrequencyType: {
      id: 2,
      code: 'repaymentFrequency.periodMonths',
      value: 'Months',
    },
    interestRatePerPeriod: 1.5,
    minInterestRatePerPeriod: 1.0,
    maxInterestRatePerPeriod: 2.0,
    interestRateFrequencyType: {
      id: 2,
      code: 'interest.month',
      value: 'Per month',
    },
    amortizationType: {
      id: 1,
      code: 'amortization.equal',
      value: 'Equal installments',
    },
    interestType: { id: 1, code: 'interest.flat', value: 'Flat' },
    interestCalculationPeriodType: {
      id: 1,
      code: 'interestCalculationPeriodType.same.as.repayment.period',
      value: 'Same as repayment period',
    },
    transactionProcessingStrategyCode: 'mifos-standard-strategy',
    status: 'loanProduct.active',
    internalSecretFineractAccountingGLId: 'SECRET_GL_CODE_123', // should not leak
  };

  describe('listProducts', () => {
    beforeEach(() => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
    });

    it('1. Borrower l?y du?c danh sÃ¡ch products + 2. Fineract product du?c mapping dÃºng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        sampleFineractProduct,
      ]);

      const products = await service.listProducts('user-1');
      expect(products).toHaveLength(1);

      const p = products[0];
      expect(p.id).toBe(99);
      expect(p.name).toBe('Sample Fineract Product');
      expect(p.shortName).toBe('P2PC');
      expect(p.purposeCategory).toBe('PERSONAL');
      expect(p.loanIntent).toBe('PERSONAL');
    });

    it('3. principal min/default/max mapping dÃºng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        sampleFineractProduct,
      ]);
      const products = await service.listProducts('user-1');

      expect(products[0].principal).toEqual({
        default: 10000000,
        min: 100000,
        max: 50000000,
      });
    });

    it('returns effective limits without overwriting Fineract product limits', async () => {
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 500 });
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          minPrincipal: 100000,
          maxPrincipal: 100000000,
        },
        {
          ...sampleFineractProduct,
          id: 100,
          shortName: 'HOME',
          minPrincipal: 100000000,
          maxPrincipal: 5000000000,
        },
      ]);

      const [consumer, home] = await service.listProducts('user-1');
      expect(consumer).toMatchObject({
        minPrincipal: 100000,
        maxPrincipal: 100000000,
        borrowerMinPrincipal: 100000,
        borrowerMaxPrincipal: 20000000,
        effectiveMinPrincipal: 100000,
        effectiveMaxPrincipal: 20000000,
        eligibleForProduct: true,
      });
      expect(home).toMatchObject({
        effectiveMinPrincipal: 100000000,
        effectiveMaxPrincipal: 20000000,
        eligibleForProduct: false,
      });
    });

    it('uses internal creditScore 400, not an unrelated AI score of 450', async () => {
      profileModel.exec.mockResolvedValue({
        ...baseProfile,
        creditScore: 500,
        aiRiskScore: 450,
      });
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          minPrincipal: 100000,
          maxPrincipal: 100000000,
        },
      ]);

      const [product] = await service.listProducts('user-1');
      expect(product.borrowerMaxPrincipal).toBe(20000000);
      expect(product.effectiveMaxPrincipal).toBe(20000000);
    });

    it('keeps the stricter Fineract product minimum and maximum', async () => {
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          minPrincipal: 20000000,
          maxPrincipal: 30000000,
        },
      ]);

      const [product] = await service.listProducts('user-1');
      expect(product.effectiveMinPrincipal).toBe(20000000);
      expect(product.effectiveMaxPrincipal).toBe(30000000);
    });

    it('4. interest configuration mapping dÃºng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        sampleFineractProduct,
      ]);
      const products = await service.listProducts('user-1');

      expect(products[0].interest).toEqual({
        default: 1.5,
        min: 1.0,
        max: 2.0,
      });
      expect(products[0].interestFrequencyType).toBe('Per month');
    });

    it('5. term configuration mapping dÃºng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        sampleFineractProduct,
      ]);
      const products = await service.listProducts('user-1');

      expect(products[0].term).toEqual({
        default: 12,
        min: 6,
        max: 24,
      });
      expect(products[0].termFrequencyType).toBe('Months');
    });

    it('6. currency mapping dÃºng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        sampleFineractProduct,
      ]);
      const products = await service.listProducts('user-1');

      expect(products[0].currency).toEqual({
        code: 'VND',
        name: 'Vietnamese Dong',
        decimalPlaces: 0,
      });
    });

    it('7. repayment/amortization mapping dÃºng n?u response expose', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        sampleFineractProduct,
      ]);
      const products = await service.listProducts('user-1');

      expect(products[0].amortizationType).toBe('Equal installments');
      expect(products[0].interestType).toBe('Flat');
    });

    it('8. Fineract tr? empty list -> valid empty result', async () => {
      fineractService.listLoanProducts.mockResolvedValue([]);
      const products = await service.listProducts('user-1');

      expect(products).toEqual([]);
    });

    it('9. Fineract unavailable -> proper upstream/system error, KHÃ”NG fake []', async () => {
      fineractService.listLoanProducts.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await expect(service.listProducts('user-1')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('10. Investor/non-borrower -> blocked (returns empty list because not eligible)', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, roles: ['INVESTOR'] });
      // since the endpoint checks eligibility first, and returns [] if not eligible.

      const products = await service.listProducts('user-1');
      expect(products).toEqual([]);
      expect(fineractService.listLoanProducts).not.toHaveBeenCalled();
    });

    it('11. Raw sensitive/internal Fineract fields -> khÃ´ng xu?t hi?n trong API response', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        sampleFineractProduct,
      ]);
      const products = await service.listProducts('user-1');

      expect(
        (products[0] as any).internalSecretFineractAccountingGLId,
      ).toBeUndefined();
      expect((products[0] as any).repaymentEvery).toBeUndefined(); // internal raw field omitted
    });
  });

  describe('getBorrowerLoanDetail', () => {
    it('returns the requested loan only when it belongs to the borrower', async () => {
      const loan = {
        id: 'loan-1',
        borrowerId: 'user-1',
        loanProductId: 99,
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
      };
      loanModel.exec.mockResolvedValue(loan);

      await expect(
        service.getBorrowerLoanDetail('user-1', 'loan-1'),
      ).resolves.toMatchObject({
        ...loan,
        loanProductName: null,
      });
      expect(loanModel.findOne).toHaveBeenCalledWith({
        id: 'loan-1',
        borrowerId: 'user-1',
      });
    });

    it('does not reveal another borrower loan', async () => {
      loanModel.exec.mockResolvedValue(null);

      await expect(
        service.getBorrowerLoanDetail('user-1', 'loan-2'),
      ).rejects.toThrow(AppException);
      expect(loanModel.findOne).toHaveBeenCalledWith({
        id: 'loan-2',
        borrowerId: 'user-1',
      });
    });
  });

  describe('staff decision identity', () => {
    const reviewItem = {
      id: 'loan-review-1',
      borrower: {
        id: 'borrower-1',
        fullName: 'Borrower One',
        status: 'ACTIVE',
        ekycStatus: 'APPROVED',
        creditScore: 600,
        creditRating: 'D',
        debtGroup: 1,
      },
      amount: 5000000,
      currency: 'VND',
      termMonths: 12,
      purpose: 'PERSONAL',
      loanProductId: 99,
      product: { id: 99, name: 'Sample Fineract Product' },
      status: 'FUNDING',
      aiScoringStatus: 'COMPLETED',
      aiRiskScore: 600,
      aiRiskLevel: 'LOW',
      aiRecommendation: 'Continue review.',
      createdAt: new Date('2026-01-01'),
      submittedAt: new Date('2026-01-01'),
      reviewReady: true,
      reviewedAt: new Date('2026-01-02'),
    };

    function configureDetail(loan: Record<string, unknown>) {
      loanModel.findOne.mockReturnValue({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(loan),
      });
      fineractService.listLoanProducts.mockResolvedValue([]);
      userModel.exec.mockResolvedValue({
        phoneNumber: '+84000000000',
        email: 'borrower@example.com',
        dateOfBirth: new Date('1990-01-01'),
      });
      profileModel.exec.mockResolvedValue({
        employmentStatus: 'EMPLOYED',
        employerName: 'Example Co',
        monthlyIncome: 20000000,
      });
      (service as any).mapReviewItems = jest
        .fn()
        .mockResolvedValue([reviewItem]);
    }

    it('resolves an approved decision to the StaffUser full name while preserving the ID', async () => {
      const approvedAt = new Date('2026-01-02');
      configureDetail({
        id: 'loan-review-1',
        borrowerId: 'borrower-1',
        approvedBy: 'staff-1',
        approvedAt,
        rejectedBy: null,
        rejectedAt: null,
      });
      staffUserModel.exec.mockResolvedValue({
        id: 'staff-1',
        fullName: 'Nguyen Van A',
        email: 'staff@example.com',
      });

      const result = await service.getLoanReviewDetail('loan-review-1');

      expect(staffUserModel.findOne).toHaveBeenCalledWith({ id: 'staff-1' });
      expect(result.decision).toMatchObject({
        approvedBy: 'staff-1',
        approvedByName: 'Nguyen Van A',
        rejectedBy: null,
        rejectedByName: null,
      });
    });

    it('resolves a rejected decision the same way and falls back safely when staff is missing', async () => {
      const rejectedAt = new Date('2026-01-03');
      configureDetail({
        id: 'loan-review-1',
        borrowerId: 'borrower-1',
        approvedBy: null,
        approvedAt: null,
        rejectedBy: 'missing-staff',
        rejectedAt,
        rejectionReason: 'Insufficient evidence',
        status: 'STOPPED',
      });
      staffUserModel.exec.mockResolvedValue(null);

      const result = await service.getLoanReviewDetail('loan-review-1');

      expect(result.decision).toMatchObject({
        approvedBy: null,
        approvedByName: null,
        rejectedBy: 'missing-staff',
        rejectedByName: null,
        rejectionReason: 'Insufficient evidence',
      });
    });
  });

  describe('listMine pagination', () => {
    it('queries one page and counts with the same borrower filter', async () => {
      const pageQuery = {
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ id: 'loan-11' }]),
      };
      const countQuery = { exec: jest.fn().mockResolvedValue(21) };
      loanModel.find.mockReturnValue(pageQuery);
      loanModel.countDocuments.mockReturnValue(countQuery);

      await expect(
        service.listMine('user-1', { page: 2, limit: 10 }),
      ).resolves.toEqual({
        items: [{ id: 'loan-11' }],
        pagination: {
          page: 2,
          limit: 10,
          totalItems: 21,
          totalPages: 3,
          hasNextPage: true,
          hasPreviousPage: true,
        },
      });
      expect(loanModel.find).toHaveBeenCalledWith({ borrowerId: 'user-1' });
      expect(pageQuery.skip).toHaveBeenCalledWith(10);
      expect(pageQuery.limit).toHaveBeenCalledWith(10);
      expect(pageQuery.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
      expect(loanModel.countDocuments).toHaveBeenCalledWith({
        borrowerId: 'user-1',
      });
    });

    it('applies status filter and returns correct last-page metadata', async () => {
      const pageQuery = {
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      };
      loanModel.find.mockReturnValue(pageQuery);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(20),
      });

      await expect(
        service.listMine('user-1', { page: 2, limit: 10, status: 'ACTIVE' }),
      ).resolves.toMatchObject({
        items: [],
        pagination: {
          totalItems: 20,
          totalPages: 2,
          hasNextPage: false,
          hasPreviousPage: true,
        },
      });
      expect(loanModel.find).toHaveBeenCalledWith({
        borrowerId: 'user-1',
        status: 'ACTIVE',
      });
    });

    it('returns an empty page with no phantom pages', async () => {
      const pageQuery = {
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      };
      loanModel.find.mockReturnValue(pageQuery);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      await expect(service.listMine('user-1')).resolves.toMatchObject({
        items: [],
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
    });
  });

  describe('createDraft', () => {
    const draftInput = {
      loanProductId: 99,
      amount: 150000,
      termMonths: 12,
      requestedInterestRate: 1.5,
      purpose: 'MEDICAL',
      expectedDisbursementDate: new Date(new Date().getTime() + 86400000), // tomorrow
      receivingAccountId: 'acc-123',
    };

    let mockLoanModel: any;

    beforeEach(() => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });

      mockLoanModel = {
        create: jest
          .fn()
          .mockImplementation((data) =>
            Promise.resolve({ _id: 'draft-1', ...data }),
          ),
        findOne: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
        countDocuments: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(0),
        }),
      };
      (service as any).loans = mockLoanModel;

      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct },
      ]);
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: 1001, externalId: 'user-1' });
      fineractService.verifySavingsAccountOwnership = jest
        .fn()
        .mockResolvedValue(true);
    });

    it('1. Eligible borrower + valid product/input -> valid (APPLICATION DRAFT returned)', async () => {
      const draft = await service.createDraft('user-1', draftInput);
      expect(draft.status).toBe('APPLICATION');
      expect(draft.applicationStep).toBe('DRAFT');
      expect(draft.amount.toString()).toMatch(/15000/);
      expect(draft.termMonths).toBe(12);
      expect(draft.loanProductId).toBe(99);
      expect(mockLoanModel.create).toHaveBeenCalled();
    });

    it('derives loanIntent from the product instead of trusting the client value', async () => {
      await service.createDraft('user-1', {
        ...draftInput,
        loanIntent: 'MEDICAL',
      } as any);

      expect(mockLoanModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ loanIntent: 'PERSONAL' }),
      );
    });

    it('2. borrower no longer eligible -> rejected', async () => {
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 200 }); // too low
      await expect(
        service.createDraft('user-1', draftInput as any),
      ).rejects.toThrow('Borrower is not eligible');
    });

    it('blocks new loan drafts while the borrower has a defaulted loan', async () => {
      mockLoanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });

      await expect(
        service.createDraft('user-1', draftInput as any),
      ).rejects.toThrow('Borrower is not eligible');
      expect(mockLoanModel.countDocuments).toHaveBeenCalledWith({
        borrowerId: 'user-1',
        repaymentStatus: 'DEFAULTED',
        status: { $in: ['ACTIVE', 'OVERDUE'] },
      });
    });

    it('3. product does not exist -> rejected', async () => {
      fineractService.listLoanProducts.mockResolvedValue([]);
      await expect(
        service.createDraft('user-1', draftInput as any),
      ).rejects.toThrow('Loan product not found or inactive');
    });

    it('4. Fineract unavailable -> upstream/system error', async () => {
      fineractService.listLoanProducts.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await expect(
        service.createDraft('user-1', draftInput as any),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('5. amount == min -> valid', async () => {
      await service.createDraft('user-1', {
        ...draftInput,
        amount: 100000,
      });
      expect(mockLoanModel.create).toHaveBeenCalled();
    });

    it('6. amount == max -> valid', async () => {
      await service.createDraft('user-1', {
        ...draftInput,
        amount: 50000000,
      });
      expect(mockLoanModel.create).toHaveBeenCalled();
    });

    it('7. amount below min -> rejected', async () => {
      await expect(
        service.createDraft('user-1', { ...draftInput, amount: 99999 } as any),
      ).rejects.toThrow(
        'Loan amount exceeds the current P2P Credit Score limit.',
      );
    });

    it('8. amount above max -> rejected', async () => {
      await expect(
        service.createDraft('user-1', {
          ...draftInput,
          amount: 50000001,
        } as any),
      ).rejects.toThrow(
        'Loan amount exceeds the current P2P Credit Score limit.',
      );
    });

    it('rejects a manually posted amount above the personalized limit', async () => {
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 500 });
      await expect(
        service.createDraft('user-1', {
          ...draftInput,
          amount: 21000000,
        } as any),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          error: 'LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT',
          creditLimit: 20000000,
          effectiveLimit: 20000000,
        }),
      });
    });

    it('9. valid term -> pass', async () => {
      await service.createDraft('user-1', {
        ...draftInput,
        termMonths: 24,
      });
      expect(mockLoanModel.create).toHaveBeenCalled();
    });

    it('10. term below allowed min -> reject', async () => {
      await expect(
        service.createDraft('user-1', { ...draftInput, termMonths: 5 } as any),
      ).rejects.toThrow('Loan term is outside allowed limits');
    });

    it('11. term above allowed max -> reject', async () => {
      await expect(
        service.createDraft('user-1', { ...draftInput, termMonths: 25 } as any),
      ).rejects.toThrow('Loan term is outside allowed limits');
    });

    it('12. backend derives expected disbursement date and ignores client values', async () => {
      const draft = await service.createDraft('user-1', {
        ...draftInput,
        expectedDisbursementDate: new Date('1999-01-01'),
      } as any);
      expect(draft.status).toBe('APPLICATION');
      expect(draft.expectedDisbursementDate).not.toEqual(
        new Date('1999-01-01'),
      );
    });

    it('14. receiving account belongs borrower -> pass', async () => {
      const draft = await service.createDraft('user-1', {
        ...draftInput,
        receivingAccountId: 'valid-acc',
      });
      expect(draft.status).toBe('APPLICATION');
      expect(
        fineractService.verifySavingsAccountOwnership,
      ).toHaveBeenCalledWith('1001', 'valid-acc');
    });

    it('15. receiving account belongs other user -> reject', async () => {
      fineractService.verifySavingsAccountOwnership.mockResolvedValue(false);
      await expect(
        service.createDraft('user-1', {
          ...draftInput,
          receivingAccountId: 'other-acc',
        } as any),
      ).rejects.toThrow(
        'Receiving account is invalid or not owned by borrower',
      );
    });

    it('16. missing minPrincipal -> LOAN_PRODUCT_CONFIGURATION_INVALID', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, minPrincipal: undefined },
      ]);
      await expect(
        service.createDraft('user-1', draftInput as any),
      ).rejects.toThrow(AppException);
    });

    it('17. missing maxPrincipal -> LOAN_PRODUCT_CONFIGURATION_INVALID', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, maxPrincipal: undefined },
      ]);
      await expect(
        service.createDraft('user-1', draftInput as any),
      ).rejects.toThrow(AppException);
    });

    it('18. malformed repaymentFrequencyType -> LOAN_PRODUCT_CONFIGURATION_INVALID', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          repaymentFrequencyType: { code: 'freq.weeks', value: 'Weeks' } as any,
        },
      ]);
      await expect(
        service.createDraft('user-1', draftInput as any),
      ).rejects.toThrow(AppException);
    });

    it('18b. Fineract months code from seeded products is accepted', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          repaymentFrequencyType: {
            id: 2,
            code: 'repaymentFrequency.periodFrequencyType.months',
            value: 'Months',
          },
        },
      ]);
      const draft = await service.createDraft('user-1', draftInput);
      expect(draft.status).toBe('APPLICATION');
    });

    it('19. repayment every 2 months (valid term)', async () => {
      // 12 months term, every 2 months => 6 repayments (valid since min=6, max=24)
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, repaymentEvery: 2 },
      ]);
      const draft = await service.createDraft('user-1', {
        ...draftInput,
        termMonths: 12,
      });
      expect(mockLoanModel.create).toHaveBeenCalled();
    });

    it('20. invalid term (not multiple of repaymentEvery)', async () => {
      // 13 months term, every 2 months => invalid
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, repaymentEvery: 2 },
      ]);
      await expect(
        service.createDraft('user-1', { ...draftInput, termMonths: 13 } as any),
      ).rejects.toThrow(
        'Loan term is not a valid multiple of the repayment frequency',
      );
    });

    it('21. valid derived term outside limits', async () => {
      // 6 months term, every 2 months => 3 repayments (invalid since min=6)
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, repaymentEvery: 2 },
      ]);
      await expect(
        service.createDraft('user-1', { ...draftInput, termMonths: 6 } as any),
      ).rejects.toThrow('Loan term is outside allowed limits');
    });

    it('22. stale final preview is rejected before Mongo persistence', async () => {
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: 1001, externalId: 'user-1' });
      jest
        .spyOn(service as any, 'calculateRepaymentPreview')
        .mockResolvedValue({ previewFingerprint: 'CANONICAL_FINGERPRINT' });

      await expect(
        service.createDraft('user-1', {
          ...draftInput,
          previewFingerprint: 'STALE_FINGERPRINT',
        }),
      ).rejects.toThrow('Loan product terms have changed');
      expect(mockLoanModel.create).not.toHaveBeenCalled();
    });

    it('23. confirmed preview creates one idempotent draft with its fingerprint', async () => {
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: 1001, externalId: 'user-1' });
      jest
        .spyOn(service as any, 'calculateRepaymentPreview')
        .mockResolvedValue({ previewFingerprint: 'CANONICAL_FINGERPRINT' });

      const draft = await service.createDraft('user-1', {
        ...draftInput,
        previewFingerprint: 'CANONICAL_FINGERPRINT',
      });

      expect(draft.status).toBe('APPLICATION');
      expect(draft.applicationStep).toBe('DRAFT');
      expect(mockLoanModel.create).toHaveBeenCalledTimes(1);
      expect(
        mockLoanModel.create.mock.calls[0][0].draftCreationFingerprint,
      ).toBe('CANONICAL_FINGERPRINT');
    });

    const prepareConfirmedPreview = () => {
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: 1001, externalId: 'user-1' });
      jest
        .spyOn(service as any, 'calculateRepaymentPreview')
        .mockResolvedValue({
          previewFingerprint: 'CANONICAL_FINGERPRINT',
          platformFee: 0,
          grossPrincipal: 150000,
          netDisbursementAmount: 150000,
          platformFeeSnapshot: {
            policyVersion: 1,
            tierId: 'test-tier',
            percentageRate: 0,
            percentageAmount: 0,
            fixedAmount: 0,
            minFee: null,
            maxFee: null,
            platformFee: 0,
            grossPrincipal: 150000,
            netDisbursementAmount: 150000,
          },
          totalInterest: 0,
          totalRepayment: 150000,
          installments: [],
        });
    };

    it('reuses the same DRAFT for a retry with the same fingerprint', async () => {
      prepareConfirmedPreview();
      const existing = {
        id: 'draft-existing',
        _id: 'storage-existing',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
      };
      mockLoanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(existing),
      });

      await expect(
        service.createDraft('user-1', {
          ...draftInput,
          previewFingerprint: 'CANONICAL_FINGERPRINT',
        }),
      ).resolves.toBe(existing);
      expect(mockLoanModel.create).not.toHaveBeenCalled();
    });

    it('keeps SUBMITTED idempotency for a retry with the same fingerprint', async () => {
      prepareConfirmedPreview();
      const existing = {
        id: 'loan-submitted',
        _id: 'storage-submitted',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
      };
      mockLoanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(existing),
      });

      await expect(
        service.createDraft('user-1', {
          ...draftInput,
          previewFingerprint: 'CANONICAL_FINGERPRINT',
        }),
      ).resolves.toBe(existing);
      expect(mockLoanModel.create).not.toHaveBeenCalled();
    });

    it.each(['STOPPED', 'COMPLETED', 'FUNDING'])(
      'creates a new DRAFT when the existing fingerprint belongs to %s',
      async (status) => {
        prepareConfirmedPreview();
        const existing = { id: `loan-${status.toLowerCase()}`, status };
        const created = {
          id: 'loan-new-attempt',
          _id: 'storage-new-attempt',
          status: 'APPLICATION',
          applicationStep: 'DRAFT',
        };
        mockLoanModel.findOne.mockReturnValue({
          exec: jest.fn().mockResolvedValue(existing),
        });
        mockLoanModel.create.mockResolvedValue(created);

        const result = await service.createDraft('user-1', {
          ...draftInput,
          previewFingerprint: 'CANONICAL_FINGERPRINT',
        });

        expect(result).toBe(created);
        expect(result.id).not.toBe(existing.id);
        expect(result.status).toBe('APPLICATION');
        expect(result.applicationStep).toBe('DRAFT');
        expect(mockLoanModel.create).toHaveBeenCalledWith(
          expect.objectContaining({
            draftCreationFingerprint: 'CANONICAL_FINGERPRINT',
            status: 'APPLICATION',
            applicationStep: 'DRAFT',
          }),
        );
      },
    );

    it('does not return REVIEW as a fresh draft', async () => {
      prepareConfirmedPreview();
      const existing = {
        id: 'loan-under-assessment',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
      };
      const created = {
        id: 'loan-new-attempt',
        _id: 'storage-new-attempt',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
      };
      mockLoanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(existing),
      });
      mockLoanModel.create.mockResolvedValue(created);

      const result = await service.createDraft('user-1', {
        ...draftInput,
        previewFingerprint: 'CANONICAL_FINGERPRINT',
      });

      expect(result).toBe(created);
      expect(result.id).not.toBe(existing.id);
      expect(result.status).toBe('APPLICATION');
      expect(result.applicationStep).toBe('DRAFT');
    });

    it('prepares a pending-signature application without submission side effects', async () => {
      prepareConfirmedPreview();
      const prepared = {
        _id: 'storage-prepared',
        id: 'loan-prepared',
        amount: toDecimal128(150000),
        currency: 'VND',
        loanProductId: 99,
        status: 'APPLICATION',
        applicationStep: 'SIGNATURE',
        termMonths: 12,
      };
      mockLoanModel.create.mockResolvedValue(prepared);

      const result = await service.submitApplication('user-1', {
        ...draftInput,
        previewFingerprint: 'CANONICAL_FINGERPRINT',
      } as any);

      expect(result).toBe(prepared);
      expect(mockLoanModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationSignatureStatus: 'PENDING',
          status: 'APPLICATION',
          applicationStep: 'SIGNATURE',
          submittedAt: null,
          termsSnapshottedAt: null,
        }),
      );
      expect(auditLogsModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOAN_APPLICATION_PREPARED_FOR_SIGNATURE',
        }),
      );
    });

    it('reuses an existing pending-signature application by preview fingerprint', async () => {
      prepareConfirmedPreview();
      const existing = {
        id: 'loan-prepared-existing',
        status: 'APPLICATION',
        applicationStep: 'SIGNATURE',
      };
      mockLoanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(existing),
      });

      await expect(
        service.submitApplication('user-1', {
          ...draftInput,
          previewFingerprint: 'CANONICAL_FINGERPRINT',
        } as any),
      ).resolves.toBe(existing);
      expect(mockLoanModel.create).not.toHaveBeenCalled();
      expect(auditLogsModel.create).not.toHaveBeenCalled();
    });
  });

  describe('checkEligibility', () => {
    it('1. BORROWER + VERIFIED + PIN + no severe debt + valid score => eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({
        ...baseProfile,
        creditScore: 500,
      });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
      expect(result.reasons).toHaveLength(0);
    });

    it('2. score = 500 => eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 500 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
    });

    it('3. score = 454 => not eligible because the limit is zero', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 454 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('CREDIT_SCORE_INSUFFICIENT');
    });

    it('4. INVESTOR => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, roles: ['INVESTOR'] });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('NOT_BORROWER');
    });

    it('5. eKYC NOT_VERIFIED => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, ekycStatus: 'PENDING' });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('EKYC_NOT_VERIFIED');
    });

    it('6. PIN not configured => not eligible', async () => {
      userModel.exec.mockResolvedValue({
        ...baseUser,
        transactionPinHash: null,
      });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('TRANSACTION_PIN_NOT_CONFIGURED');
    });

    it('7. current Debt Group 3 => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 3 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('SEVERE_DELINQUENCY');
    });

    it('8. current Debt Group 4 => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 4 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('SEVERE_DELINQUENCY');
    });

    it('9. current Debt Group 5 => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 5 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('SEVERE_DELINQUENCY');
    });

    it('10. current Debt Group 2 => does not trigger severe-debt block', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 2 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
      expect(result.reasons).not.toContain('SEVERE_DELINQUENCY');
    });

    it('11. new borrower without current debt treats missing debtGroup as clean baseline', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: null });
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
      expect(result.reasons).not.toContain('RISK_DATA_UNAVAILABLE');
    });

    it('11b. active loan with missing debtGroup fails closed', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: null });
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });
      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('RISK_DATA_UNAVAILABLE');
    });

    it('12. missing credit score defaults to the neutral score', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({
        ...baseProfile,
        creditScore: null,
      });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
    });

    it('13. disabled user => correct behavior if applicable', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, status: 'BANNED' });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('ACCOUNT_NOT_ACTIVE');
    });

    it('14. user not found throws AppException', async () => {
      userModel.exec.mockResolvedValue(null);

      await expect(service.checkEligibility('user-1')).rejects.toThrow(
        AppException,
      );
    });
  });

  describe('submitLoan', () => {
    beforeEach(() => {
      jest.spyOn(service, 'checkEligibility').mockResolvedValue({
        eligible: true,
        reasons: [],
      });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
      creditScoringPort.scoreLoan.mockResolvedValue({
        score: 450,
        probabilityOfDefault: 0.1,
        riskLevel: 'LOW',
        recommendation: 'REVIEW',
        modelVersion: 'dev-mock-v1',
      });

      loanModel.findOne.mockResolvedValue({
        _id: 'draft-1',
        id: 'draft-1',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: 'PERSONAL',
        loanProductId: 1,
        amount: 10000000,
        termMonths: 6,
        expectedNumberOfRepayments: 6,
        expectedDisbursementDate: new Date(),
        receivingAccountId: 'acc-1',
        acceptedInterestRatePerPeriod: 1.5,
      });

      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          documentHash: 'application-contract-hash',
          previewFingerprint: 'MOCK_FINGERPRINT',
          termsSnapshot: {
            amount: 10000000,
            annualInterestRate: 1.5,
            termMonths: 6,
            platformFeeSnapshot: {
              policyVersion: 5,
              tierId: 'signed-tier-v5',
              percentageRate: 0.02,
              percentageAmount: 200_000,
              fixedAmount: 50_000,
              minFee: null,
              maxFee: null,
              platformFee: 250_000,
              grossPrincipal: 10_000_000,
              netDisbursementAmount: 9_750_000,
            },
          },
          version: 1,
        }),
      });

      fineractService.findClient = jest.fn().mockResolvedValue({ id: 100 });
      fineractService.verifySavingsAccountOwnership = jest
        .fn()
        .mockResolvedValue(true);
      fineractService.listLoanProducts.mockResolvedValue([
        {
          id: 1,
          name: 'P2P Consumer Loan',
          shortName: 'P2PC',
          status: 'loanProduct.active',
          minPrincipal: 100000,
          maxPrincipal: 100000000,
          interestRatePerPeriod: 1.5,
          minInterestRatePerPeriod: 1.0,
          maxInterestRatePerPeriod: 2.0,
          repaymentEvery: 1,
          repaymentFrequencyType: {
            id: 2,
            code: 'repaymentFrequency.periodMonths',
          },
          interestRateFrequencyType: {
            id: 2,
            code: 'interestRateFrequency.periodMonths',
          },
          amortizationType: { id: 1, code: 'amortization.equal' },
          interestType: { id: 0, code: 'interest.decliningBalance' },
          interestCalculationPeriodType: {
            id: 1,
            code: 'interestCalculationPeriodType.same.as.repayment.period',
          },
          transactionProcessingStrategyCode: 'mifos-standard-strategy',
        },
      ]);
      fineractService.calculateLoanSchedule = jest.fn().mockResolvedValue({
        totalRepaymentExpected: 10150000,
        periods: [],
      });
      jest
        .spyOn(service as any, 'generatePreviewFingerprint')
        .mockReturnValue('MOCK_FINGERPRINT');
      loanModel.findOneAndUpdate.mockResolvedValue({
        _id: 'draft-1',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        termMonths: 6,
        loanProductId: 1,
        submittedAt: new Date(),
      });
    });

    it('should submit a valid draft successfully', async () => {
      const currentPolicy = { quote: jest.fn().mockResolvedValue({ platformFee: 500_000 }) };
      (service as any).platformFeePolicy = currentPolicy;
      const result = await service.submitLoan('user-1', 'draft-1', {
        previewFingerprint: 'MOCK_FINGERPRINT',
      });
      expect(result.status).toBe('APPLICATION');
      expect(result.applicationStep).toBe('RECEIVED');
      expect(loanModel.findOneAndUpdate).toHaveBeenCalled();
      expect(currentPolicy.quote).not.toHaveBeenCalled();
      const submissionUpdate = loanModel.findOneAndUpdate.mock.calls[0][1].$set;
      expect(submissionUpdate.acceptedPlatformFee.toString()).toBe('250000.0000');
      expect(submissionUpdate.netDisbursementAmount.toString()).toBe('9750000.0000');
    });

    it('keeps the borrower-signed early settlement policy when admin settings change before later processing', async () => {
      const signedPolicy = { ...structuredClone(DEFAULT_EARLY_SETTLEMENT_POLICY), policyVersion: 4 };
      const changedAdminPolicy = { ...structuredClone(DEFAULT_EARLY_SETTLEMENT_POLICY), policyVersion: 5,
        tiers: DEFAULT_EARLY_SETTLEMENT_POLICY.tiers.map((tier, index) => ({ ...tier, rate: [0, .01, .02, .04][index] })) };
      const signedAt = new Date('2026-02-03T04:05:06.000Z');
      contractModel.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue({
        documentHash: 'application-contract-hash', previewFingerprint: 'MOCK_FINGERPRINT', signedAt,
        termsSnapshot: {
          amount: 10000000, annualInterestRate: 1.5, termMonths: 6,
          earlySettlementPolicy: signedPolicy,
          platformFeeSnapshot: { policyVersion: 5, tierId: 'signed-tier-v5', percentageRate: 0.02,
            percentageAmount: 200_000, fixedAmount: 50_000, minFee: null, maxFee: null,
            platformFee: 250_000, grossPrincipal: 10_000_000, netDisbursementAmount: 9_750_000 },
        }, version: 1,
      }) });
      const getCurrentAdminPolicy = jest.fn().mockResolvedValue({ value: changedAdminPolicy });
      (service as any).systemSettings = { getSection: getCurrentAdminPolicy };

      await service.submitLoan('user-1', 'draft-1', { previewFingerprint: 'MOCK_FINGERPRINT' });

      const submissionUpdate = loanModel.findOneAndUpdate.mock.calls[0][1].$set;
      expect(submissionUpdate.earlySettlementPolicySnapshot).toEqual({ ...signedPolicy, snapshotAt: signedAt.toISOString() });
      expect(getCurrentAdminPolicy).not.toHaveBeenCalled();
    });

    it('rejects an unsigned draft before schedule recalculation or AI scoring', async () => {
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-unsigned',
        id: 'draft-unsigned',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'PENDING',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: null,
      });

      await expect(
        service.submitLoan('user-1', 'draft-unsigned', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toMatchObject({ code: 'LOAN_SIGNATURE_REQUIRED' });
      expect(fineractService.calculateLoanSchedule).not.toHaveBeenCalled();
      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
    });

    it('should fail if eligibility changed', async () => {
      jest.spyOn(service, 'checkEligibility').mockResolvedValue({
        eligible: false,
        reasons: ['Score too low'],
      });

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow('Borrower is no longer eligible');
    });

    it('rejects a draft when the current borrower limit decreases before submit', async () => {
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 500 });
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-1',
        id: 'draft-1',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        loanProductId: 1,
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: 'PERSONAL',
        amount: 21000000,
        termMonths: 6,
        expectedNumberOfRepayments: 6,
        expectedDisbursementDate: new Date(),
        receivingAccountId: 'acc-1',
        acceptedInterestRatePerPeriod: 1.5,
      });

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          error: 'LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT',
          effectiveLimit: 20000000,
        }),
      });
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('should fail if preview is stale', async () => {
      jest
        .spyOn(service as any, 'generatePreviewFingerprint')
        .mockReturnValue('CHANGED_FINGERPRINT');

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow(
        'Loan product terms have changed. Please review the new repayment schedule.',
      );
    });

    it('rejects a draft without a loan intent before recalculating its schedule', async () => {
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-no-intent',
        id: 'draft-no-intent',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: null,
      });

      await expect(
        service.submitLoan('user-1', 'draft-no-intent', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toMatchObject({ code: 'LOAN_AI_INPUT_INCOMPLETE' });
      expect(fineractService.findClient).not.toHaveBeenCalled();
    });

    it('should fail if schedule changed but total is same (same-total/different-schedule)', async () => {
      fineractService.calculateLoanSchedule = jest.fn().mockResolvedValue({
        totalRepaymentExpected: 10150000, // same total
        periods: [
          {
            period: 1,
            dueDate: [2026, 8, 10],
            principalDue: 5000000,
            interestDue: 75000,
            totalDueForPeriod: 5075000,
          },
          {
            period: 2,
            dueDate: [2026, 9, 10],
            principalDue: 5000000,
            interestDue: 75000,
            totalDueForPeriod: 5075000,
          }, // changed schedule
        ],
      });

      // The mock fingerprint generator needs to be restored to actually calculate the difference,
      // but since we already spy on it, we can just return a different fingerprint.
      jest
        .spyOn(service as any, 'generatePreviewFingerprint')
        .mockReturnValue('DIFFERENT_SCHEDULE_FINGERPRINT');

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow(
        'Loan product terms have changed. Please review the new repayment schedule.',
      );
    });

    it('should prevent double submission (not found/updated)', async () => {
      fineractService.calculateLoanSchedule = jest.fn().mockResolvedValue({
        totalRepaymentExpected: 11800,
        periods: [],
      });
      loanModel.findOneAndUpdate.mockResolvedValue(null);

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow(
        'Failed to submit loan. It may have been concurrently modified.',
      );
    });

    it('should return loan if already submitted (idempotency)', async () => {
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-1',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
      });

      const result = await service.submitLoan('user-1', 'draft-1', {
        previewFingerprint: 'MOCK_FINGERPRINT',
      });

      expect(result.status).toBe('APPLICATION');
      expect(result.applicationStep).toBe('RECEIVED');
      expect(fineractService.findClient).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe('executeAiScoring', () => {
    const riskReadyProfile = {
      creditScore: 500,
      employmentLengthYears: 3,
      homeOwnership: 'RENT',
      monthlyIncome: 10_000_000,
      userId: 'user-1',
    };

    function mockRiskInputSources(profile: any = riskReadyProfile) {
      profileModel.findOne.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(profile) }),
      });
      userModel.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue({ dateOfBirth: new Date('1990-01-01') }),
          }),
        }),
      });
    }

    it('persists per-loan AI output without changing the borrower P2P credit score', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-1',
        id: 'loan-public-1',
        borrowerId: 'user-1',
        status: 'CREDIT_ASSESSMENT',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'EDUCATION',
      });
      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 450,
        probabilityOfDefault: 0.08,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-1');

      expect(creditScoringPort.scoreLoan).toHaveBeenCalledWith(
        'loan-public-1',
        {
          personAge: expect.any(Number),
          personIncomeMonthlyVnd: 10_000_000,
          personHomeOwnership: 'RENT',
          personEmploymentLengthYears: 3,
          loanIntent: 'EDUCATION',
          loanAmountVnd: 10_000_000,
          loanAnnualInterestRate: 18,
          loanPercentIncome: 10_000_000 / 120_000_000,
          priorDefaultOnFile: 'N',
          creditHistoryLengthYears: 2,
        },
      );
      expect(loanModel.findByIdAndUpdate).toHaveBeenCalledWith('mongo-loan-1', {
        $set: expect.objectContaining({
          aiPredictedStatus: 0,
          aiProbabilityOfDefault: 0.08,
          aiRecommendation: 'Continue the standard staff review.',
          aiRiskLevel: 'LOW',
          aiRiskScore: 450,
          aiModelVersion: 'xgboost-credit-risk-v1',
          aiScoredAt: expect.any(Date),
          aiScoringFailureCode: null,
          aiScoringMissingInputs: [],
          aiScoringStatus: 'COMPLETED',
          aiInputHash: expect.any(String),
          aiInputSnapshot: expect.objectContaining({
            policyVersion: 'loan-risk-input-v2',
            features: expect.objectContaining({
              cb_person_default_on_file: {
                value: 'N',
                source: 'SYSTEM_ASSUMPTION',
              },
              cb_person_cred_hist_length: {
                value: 2,
                source: 'MODEL_MINIMUM_FALLBACK',
              },
            }),
          }),
        }),
      });
      expect(profileModel.findOneAndUpdate).toBeUndefined();
    });

    it('always sends N for the default feature even when a legacy profile says true', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-legacy-default',
        id: 'loan-public-legacy-default',
        borrowerId: 'user-1',
        status: 'CREDIT_ASSESSMENT',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
      });
      mockRiskInputSources({ ...riskReadyProfile, hasPriorDefault: true });
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 450,
        probabilityOfDefault: 0.08,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-legacy-default');

      expect(creditScoringPort.scoreLoan).toHaveBeenCalledWith(
        'loan-public-legacy-default',
        expect.objectContaining({ priorDefaultOnFile: 'N' }),
      );
      const completed = loanModel.findByIdAndUpdate.mock.calls[0][1].$set;
      expect(
        completed.aiInputSnapshot.features.cb_person_default_on_file,
      ).toEqual({
        value: 'N',
        source: 'SYSTEM_ASSUMPTION',
      });
    });

    it('does not auto-approve an application above the configured threshold', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-2',
        id: 'loan-public-2',
        borrowerId: 'user-1',
        status: 'CREDIT_ASSESSMENT',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'MEDICAL',
      });
      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 320,
        probabilityOfDefault: 0.92,
        predictedStatus: 1,
        recommendation: 'Perform enhanced staff review.',
        riskLevel: 'HIGH',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-2');

      expect(loanModel.findByIdAndUpdate).toHaveBeenCalledWith(
        'mongo-loan-2',
        expect.objectContaining({
          $set: expect.not.objectContaining({ status: expect.anything() }),
        }),
      );
    });

    it('auto-approves a low-risk application using the configured threshold', async () => {
      const scoredLoan = {
        _id: 'mongo-loan-auto-approved',
        id: 'loan-public-auto-approved',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
        applicationSignatureStatus: 'SIGNED',
      };
      loanModel.findOneAndUpdate
        .mockResolvedValueOnce(scoredLoan)
        .mockResolvedValueOnce({ ...scoredLoan, status: 'FUNDING' });
      loanModel.findById = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(scoredLoan),
          }),
        }),
      });
      userModel.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({
              enabled: true,
              ekycStatus: 'APPROVED',
              status: 'ACTIVE',
            }),
          }),
        }),
      });
      mockRiskInputSources();
      userModel.findOne
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                dateOfBirth: new Date('1990-01-01'),
              }),
            }),
          }),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                enabled: true,
                ekycStatus: 'APPROVED',
                status: 'ACTIVE',
              }),
            }),
          }),
        });
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 470,
        probabilityOfDefault: 0.14,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });
      (service as any).systemSettings = {
        getLoanRiskPolicy: jest.fn().mockResolvedValue({
          autoApprovalEnabled: true,
          autoApprovalThreshold: 0.15,
          assistedReviewThreshold: 0.25,
          maxAutoApprovalAmount: null,
          policyVersion: 'test-policy-v1',
        }),
      };

      await service.executeAiScoring('mongo-loan-auto-approved');

      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-auto-approved',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: expect.objectContaining({
            status: 'FUNDING',
            approvedBy: 'system:auto-approval',
            approvedAt: expect.any(Date),
            decisionMode: 'AUTO',
            decisionOutcome: 'APPROVED',
          }),
        },
        { returnDocument: 'after' },
      );
      expect(auditLogsModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOAN_AUTO_APPROVED',
          metadata: expect.objectContaining({
            probabilityOfDefault: 0.14,
            autoApprovalThreshold: 0.15,
          }),
        }),
      );
      expect(notificationService.create).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
        expect.any(String),
      );
    });

    it('fails closed to manual review when the decision policy is unavailable', async () => {
      const scoredLoan = {
        _id: 'mongo-loan-policy-failure',
        id: 'loan-public-policy-failure',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
        applicationSignatureStatus: 'SIGNED',
      };
      loanModel.findOneAndUpdate
        .mockResolvedValueOnce(scoredLoan)
        .mockResolvedValueOnce({ ...scoredLoan, requiresHumanDecision: true });
      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 470,
        probabilityOfDefault: 0.14,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });
      (service as any).systemSettings = {
        getLoanRiskPolicy: jest
          .fn()
          .mockRejectedValue(new Error('settings database unavailable')),
      };

      await service.executeAiScoring('mongo-loan-policy-failure');

      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-policy-failure',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: {
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            decisionSource: 'SYSTEM_POLICY',
            decisionReasons: ['DECISION_POLICY_UNAVAILABLE'],
            requiresHumanDecision: true,
          },
        },
        { returnDocument: 'after' },
      );
      expect(notificationService.create).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
        expect.any(String),
      );
    });

    it('saves a threshold without approving previously scored loans', async () => {
      const candidate = {
        _id: 'mongo-loan-existing',
        id: 'loan-existing',
        borrowerId: 'user-1',
        aiProbabilityOfDefault: 0.17,
      };
      loanModel.find.mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([candidate]),
          }),
        }),
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        ...candidate,
        status: 'FUNDING',
      });
      (service as any).systemSettings = {
        saveSection: jest.fn().mockResolvedValue({
          section: 'loan-risk',
          value: { autoApprovalThreshold: 0.25 },
        }),
        getAutoApprovalThreshold: jest.fn().mockResolvedValue(0.25),
      };

      const result = await service.saveAutoApprovalSettings(
        { autoApprovalThreshold: 0.25 },
        'admin-1',
      );

      expect(result.autoApprovedCount).toBe(0);
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(auditLogsModel.create).not.toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOAN_AUTO_APPROVED',
          targetId: 'loan-existing',
          metadata: expect.objectContaining({
            source: 'AUTO_APPROVAL_THRESHOLD_UPDATED',
          }),
        }),
      );
    });

    describe('explicit batch approval', () => {
      const policy = {
        autoApprovalEnabled: true,
        autoApprovalThreshold: 0.25,
        assistedReviewThreshold: null,
        maxAutoApprovalAmount: 40_000_000,
        policyVersion: 'version-1',
      };
      const candidate = {
        _id: 'storage-1',
        id: 'loan-1',
        referenceCode: 'LN001',
        amount: 20_000_000,
        aiProbabilityOfDefault: 0.03,
      };

      beforeEach(() => {
        (service as any).systemSettings = {
          getLoanRiskPolicy: jest.fn().mockResolvedValue(policy),
        };
        userModel.collection = { name: 'users' };
        loanModel.aggregate = jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([candidate]),
        });
      });

      it('previews signed and scored loans below the saved threshold without approving them', async () => {
        const result = await service.previewAutoApprovalBatch();

        expect(result).toEqual({
          policy,
          hasMore: false,
          loans: [{
            id: 'loan-1',
            referenceCode: 'LN001',
            amount: 20_000_000,
            probabilityOfDefault: 0.03,
          }],
        });
        const pipeline = loanModel.aggregate.mock.calls[0][0];
        expect(pipeline[0].$match).toEqual({
          status: 'APPLICATION',
          applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
          applicationSignatureStatus: 'SIGNED',
          aiScoringStatus: 'COMPLETED',
          aiProbabilityOfDefault: { $gte: 0, $lt: 0.25 },
          decisionOutcome: { $in: ['PENDING', null] },
          amount: { $lte: 40_000_000 },
        });
        expect(pipeline[1].$lookup.pipeline[0].$match).toEqual({
          status: 'ACTIVE',
          ekycStatus: 'APPROVED',
          enabled: { $ne: false },
        });
        expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      });

      it.each(['RECEIVED', 'REVIEW'] as const)('opens funding from APPLICATION/%s only for confirmed loans and records the admin', async (applicationStep) => {
        loanModel.findById = jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ...candidate,
            borrowerId: 'borrower-1',
            status: 'APPLICATION',
            applicationStep,
            applicationSignatureStatus: 'SIGNED',
          }),
        });
        userModel.exec.mockResolvedValue({ status: 'ACTIVE', ekycStatus: 'APPROVED' });
        loanModel.findOneAndUpdate.mockResolvedValue({
          status: 'FUNDING',
          borrowerId: 'borrower-1',
        });

        const result = await service.approveBatchByPolicy(['loan-1', 'no-longer-eligible'], 'version-1', 'admin-1');

        expect(result).toEqual({ approvedIds: ['loan-1'], skippedIds: ['no-longer-eligible'], failedIds: [] });
        expect(loanModel.aggregate.mock.calls[0][0][0].$match.id)
          .toEqual({ $in: ['loan-1', 'no-longer-eligible'] });
        expect(loanModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
        expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ _id: 'storage-1', status: 'APPLICATION', applicationStep, aiScoringStatus: 'COMPLETED', aiProbabilityOfDefault: 0.03 }),
          { $set: expect.objectContaining({ status: 'FUNDING', applicationStep: null, decisionOutcome: 'APPROVED' }) },
          { returnDocument: 'after' },
        );
        expect(auditLogsModel.create).toHaveBeenCalledWith(
          expect.objectContaining({ action: 'LOAN_AUTO_APPROVED', actorUserId: 'admin-1', targetId: 'loan-1' }),
        );
      });

      it('requires a new preview when the approval policy changes', async () => {
        await expect(service.approveBatchByPolicy(['loan-1'], 'old-version', 'admin-1'))
          .rejects.toThrow();
        expect(loanModel.aggregate).not.toHaveBeenCalled();
        expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      });
    });

    it('marks an incomplete real-data mapping retryable without calling the model', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-3',
        id: 'loan-public-3',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: null,
      });
      mockRiskInputSources({ creditScore: 500, userId: 'user-1' });

      await service.executeAiScoring('mongo-loan-3');

      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-3',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: expect.objectContaining({
            aiScoringFailureCode: 'LOAN_AI_INPUT_INCOMPLETE',
            aiScoringStatus: 'RETRY_REQUIRED',
            aiScoringMissingInputs: expect.arrayContaining([
              expect.objectContaining({
                field: 'person_income',
                issue: 'missing',
              }),
            ]),
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            requiresHumanDecision: true,
          }),
        },
        { returnDocument: 'after' },
      );
    });

    it('recovers from incomplete borrower inputs after the profile is completed and AI is retried', async () => {
      const retryableLoan = {
        _id: 'mongo-loan-recovery',
        id: 'loan-recovery',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
      };
      loanModel.findOneAndUpdate.mockResolvedValue(retryableLoan);
      mockRiskInputSources({ creditScore: 500, userId: 'user-1' });

      await service.executeAiScoring('mongo-loan-recovery');
      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-recovery',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: expect.objectContaining({
            aiScoringFailureCode: 'LOAN_AI_INPUT_INCOMPLETE',
            aiScoringStatus: 'RETRY_REQUIRED',
            aiScoringMissingInputs: expect.arrayContaining([
              expect.objectContaining({
                field: 'person_income',
                issue: 'missing',
              }),
            ]),
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            requiresHumanDecision: true,
          }),
        },
        { returnDocument: 'after' },
      );

      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 470,
        probabilityOfDefault: 0.14,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-recovery');

      expect(creditScoringPort.scoreLoan).toHaveBeenCalledWith(
        'loan-recovery',
        expect.objectContaining({
          creditHistoryLengthYears: 2,
          priorDefaultOnFile: 'N',
          personIncomeMonthlyVnd: 10_000_000,
        }),
      );
      expect(loanModel.findByIdAndUpdate).toHaveBeenLastCalledWith(
        'mongo-loan-recovery',
        expect.objectContaining({
          $set: expect.objectContaining({ aiScoringStatus: 'COMPLETED' }),
        }),
      );
    });

    it('classifies an out-of-range profile value as invalid', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-invalid',
        id: 'loan-invalid',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
      });
      mockRiskInputSources({ ...riskReadyProfile, employmentLengthYears: -2 });

      await service.executeAiScoring('mongo-loan-invalid');

      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-invalid',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.objectContaining({
          $set: expect.objectContaining({
            aiScoringMissingInputs: expect.arrayContaining([
              expect.objectContaining({
                field: 'person_emp_length',
                issue: 'invalid',
              }),
            ]),
          }),
        }),
        { returnDocument: 'after' },
      );
    });

    it('does not score when another worker has already claimed the application', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await service.executeAiScoring('draft-1');

      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('invalidates a persisted development mock when the active provider is HTTP', async () => {
      const legacyMock = {
        _id: 'mongo-loan-legacy',
        id: 'loan-legacy',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        applicationSignatureStatus: 'SIGNED',
        aiScoringStatus: 'COMPLETED',
        aiModelVersion: 'dev-mock-v1',
      };
      loanModel.exec.mockResolvedValueOnce(legacyMock);
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        ...legacyMock,
        applicationStep: 'REVIEW',
        aiScoringStatus: 'RUNNING',
      });
      (service as any).config = {
        get: jest.fn().mockReturnValue('http'),
      };
      jest.spyOn(service as any, 'runAiScoring').mockResolvedValue(undefined);
      jest.spyOn(service, 'getLoanReviewDetail').mockResolvedValue({} as any);

      await service.requestAiRiskAssessment('loan-legacy', 'staff-1');

      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: 'mongo-loan-legacy',
          $or: [
            { aiScoringStatus: { $nin: ['RUNNING', 'COMPLETED'] } },
            {
              aiScoringStatus: 'COMPLETED',
              aiModelVersion: { $in: ['dev-mock-v1', null] },
            },
          ],
        }),
        expect.any(Object),
        { returnDocument: 'after' },
      );
      expect(loanModel.findOneAndUpdate.mock.calls[0][1]).toEqual({
        $set: expect.objectContaining({
          aiModelVersion: null,
          aiProbabilityOfDefault: null,
          aiRiskLevel: null,
          aiScoredAt: null,
          aiScoringStatus: 'RUNNING',
        }),
      });
    });

    it('reuses a completed real-model result when the active provider is HTTP', async () => {
      const realResult = {
        _id: 'mongo-loan-real',
        id: 'loan-real',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        applicationSignatureStatus: 'SIGNED',
        aiScoringStatus: 'COMPLETED',
        aiModelVersion: 'xgboost-credit-risk-v1',
      };
      loanModel.exec.mockResolvedValueOnce(realResult);
      (service as any).config = {
        get: jest.fn().mockReturnValue('http'),
      };
      const detail = { id: 'loan-real' } as any;
      jest.spyOn(service, 'getLoanReviewDetail').mockResolvedValue(detail);

      const result = await service.requestAiRiskAssessment(
        'loan-real',
        'staff-1',
      );

      expect(result).toBe(detail);
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe('Phase 08 - Review and Approval', () => {
    it('1. getReviewableLoans returns REVIEW loans regardless of AI state', async () => {
      loanModel.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue([
                { _id: 'loan-1', status: 'APPLICATION', applicationStep: 'REVIEW' },
              ]),
          }),
        }),
      });

      const res = await service.getReviewableLoans();
      expect(loanModel.find).toHaveBeenCalledWith({
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        $or: [
          { requiresHumanDecision: true },
          { requiresHumanDecision: { $exists: false } },
        ],
      });
      expect(res).toHaveLength(1);
    });

    it('keeps old funding snapshots after a policy change and applies the new policy to new loans', async () => {
      const policyLookup = jest.fn()
        .mockResolvedValueOnce({ fundingDurationDays: 30 })
        .mockResolvedValueOnce({ fundingDurationDays: 45 });
      (service as any).systemSettings = { getFundingPolicy: policyLookup };
      const originalStart = new Date('2026-01-01T00:00:00.000Z');
      const existingLoanSnapshot = await (service as any).fundingSnapshotFields(originalStart);
      const existingDeadline = existingLoanSnapshot.fundingExpiresAt.getTime();
      const newLoanSnapshot = await (service as any).fundingSnapshotFields(new Date('2026-02-01T00:00:00.000Z'));
      expect(existingLoanSnapshot.fundingDurationDays).toBe(30);
      expect(existingLoanSnapshot.fundingExpiresAt.getTime()).toBe(existingDeadline);
      expect(newLoanSnapshot.fundingDurationDays).toBe(45);
      expect(newLoanSnapshot.fundingExpiresAt.getTime() - newLoanSnapshot.fundingStartedAt.getTime()).toBe(45 * 24 * 60 * 60 * 1000);
    });

    it('2. approveLoan successfully transitions status directly to FUNDING', async () => {
      loanModel.findOne.mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue({
          applicationSignatureStatus: 'SIGNED',
          decisionMode: 'MANUAL',
          decisionReasons: [],
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
        }),
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-1',
        status: 'FUNDING',
        aiRiskLevel: 'LOW',
        aiScoringStatus: 'COMPLETED',
      });

      const res = await service.approveLoan('loan-1', 'admin-1');

      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-1',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          applicationSignatureStatus: 'SIGNED',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.objectContaining({ $set: expect.objectContaining({ status: 'FUNDING', approvedBy: 'admin-1' }) }),
        { returnDocument: 'after' },
      );
      expect(res.status).toBe('FUNDING');
      const fundingSnapshot = loanModel.findOneAndUpdate.mock.calls[0][1].$set;
      expect(fundingSnapshot.fundingDurationDays).toBe(30);
      expect(fundingSnapshot.fundingStartedAt).toBeInstanceOf(Date);
      expect(fundingSnapshot.fundingExpiresAt.getTime() - fundingSnapshot.fundingStartedAt.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
    });

    it('3. rejectLoan successfully transitions status to STOPPED with reason', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-2',
        status: 'STOPPED',
        aiRiskLevel: 'HIGH',
        aiScoringStatus: 'RETRY_REQUIRED',
        aiScoringFailureCode: 'LOAN_AI_INPUT_INCOMPLETE',
      });

      const res = await service.rejectLoan('loan-2', 'admin-1', 'Too risky');

      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-2',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.objectContaining({ $set: expect.objectContaining({ status: 'STOPPED', rejectedBy: 'admin-1', rejectionReason: 'Too risky' }) }),
        { returnDocument: 'after' },
      );
      expect(res.status).toBe('STOPPED');
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
    });

    it('allows an authorized staff member to approve a HIGH-risk loan', async () => {
      loanModel.findOne.mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue({
          applicationSignatureStatus: 'SIGNED',
          decisionMode: 'MANUAL',
          decisionReasons: [],
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
        }),
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-high',
        aiRiskLevel: 'HIGH',
        aiScoringStatus: 'COMPLETED',
        borrowerId: 'user-1',
        status: 'FUNDING',
      });

      await expect(
        service.approveLoan('loan-high', 'admin-1'),
      ).resolves.toMatchObject({ status: 'FUNDING' });
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-high',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          applicationSignatureStatus: 'SIGNED',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.any(Object),
        { returnDocument: 'after' },
      );
    });

    it('allows an authorized staff member to reject when AI is unavailable', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-unavailable',
        aiRiskLevel: null,
        aiScoringFailureCode: 'AI_SCORING_UNAVAILABLE',
        aiScoringStatus: 'RETRY_REQUIRED',
        borrowerId: 'user-1',
        status: 'STOPPED',
      });

      await expect(
        service.rejectLoan(
          'loan-unavailable',
          'admin-1',
          'Insufficient supporting documents',
        ),
      ).resolves.toMatchObject({ status: 'STOPPED' });
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-unavailable',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.any(Object),
        { returnDocument: 'after' },
      );
    });

    it('4. rejectLoan throws BadRequest if reason is missing', async () => {
      await expect(
        service.rejectLoan('loan-2', 'admin-1', '   '),
      ).rejects.toThrow('Rejection reason is required.');
    });

    it('5. approveLoan throws if loan not found (concurrent mod or not eligible)', async () => {
      loanModel.findOne.mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue(null),
      }).mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(null),
          }),
        }),
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await expect(
        service.approveLoan('loan-unknown', 'admin-1'),
      ).rejects.toThrow('Loan was not found');
    });

    it('6. summarizes application statuses without changing any loan state', async () => {
      const counts: Record<string, number> = {
        APPLICATION: 5,
        FUNDING: 4,
        FUNDED: 5,
        ACTIVE: 6,
        OVERDUE: 1,
        COMPLETED: 5,
        STOPPED: 2,
      };
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
      loanModel.countDocuments.mockImplementation((filter: any) => ({
        exec: jest.fn().mockResolvedValue(
          filter.status ? counts[filter.status] : filter.$and ? 9 : total,
        ),
      }));

      await expect(service.getLoanReviewSummary()).resolves.toEqual({
        total,
        needsHumanReview: 9,
        ...counts,
      });
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('7. applies pagination and review filters in Mongo, then maps product details', async () => {
      const paginatedLoans = [
        {
          id: 'loan-page-2',
          borrowerId: 'borrower-1',
          amount: toDecimal128(10_000_000),
          currency: 'VND',
          termMonths: 12,
          purpose: 'Education',
          loanProductId: 99,
          status: 'CREDIT_ASSESSMENT',
          aiScoringStatus: 'COMPLETED',
          aiRiskScore: 23,
          aiRiskLevel: 'LOW',
          createdAt: new Date('2026-08-14T00:00:00.000Z'),
          submittedAt: new Date('2026-08-14T08:00:00.000Z'),
        },
      ];
      const loanQuery = {
        select: jest.fn(),
        sort: jest.fn(),
        skip: jest.fn(),
        limit: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue(paginatedLoans),
      };
      loanQuery.select.mockReturnValue(loanQuery);
      loanQuery.sort.mockReturnValue(loanQuery);
      loanQuery.skip.mockReturnValue(loanQuery);
      loanQuery.limit.mockReturnValue(loanQuery);
      loanQuery.lean.mockReturnValue(loanQuery);
      loanModel.find.mockReturnValue(loanQuery);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(21),
      });
      userModel.find = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              {
                id: 'borrower-1',
                fullName: 'Borrower One',
                status: 'ACTIVE',
                ekycStatus: 'APPROVED',
              },
            ]),
          }),
        }),
      });
      profileModel.find = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue([
                { userId: 'borrower-1', creditScore: 650, debtGroup: 1 },
              ]),
          }),
        }),
      });
      fineractService.listLoanProducts.mockResolvedValue([
        { id: 99, name: 'Education Loan' },
      ]);

      creditScoreService.getActiveBands.mockResolvedValue(P2P_CREDIT_BANDS.map((band) =>
        band.rating === 'EXCELLENT' ? { ...band, minimumScore: 650, maximumScore: 660 } : band));
      const result = await service.getReviewableLoans({
        creditRating: 'EXCELLENT',
        page: 2,
        limit: 10,
        status: 'CREDIT_ASSESSMENT',
        loanProductId: 99,
        aiRiskLevel: 'LOW',
        fromDate: '2026-08-01',
        toDate: '2026-08-15',
      });

      expect(loanModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'CREDIT_ASSESSMENT',
          loanProductId: 99,
          aiRiskLevel: 'LOW',
          aiScoringStatus: 'COMPLETED',
          submittedAt: {
            $gte: new Date('2026-08-01'),
            $lt: new Date('2026-08-16'),
          },
        }),
      );
      expect(profileModel.find).toHaveBeenCalledWith({ creditScore: { $gte: 650, $lte: 660 } });
      expect(loanModel.countDocuments).toHaveBeenCalledWith(expect.objectContaining({ borrowerId: { $in: ['borrower-1'] } }));
      expect(loanModel.find).toHaveBeenCalledWith(expect.objectContaining({ borrowerId: { $in: ['borrower-1'] } }));
      expect(loanQuery.skip).toHaveBeenCalledWith(10);
      expect(loanQuery.limit).toHaveBeenCalledWith(10);
      expect(result).toMatchObject({
        page: 2,
        limit: 10,
        total: 21,
        totalPages: 3,
        items: [
          expect.objectContaining({
            id: 'loan-page-2',
            product: { id: 99, name: 'Education Loan' },
          }),
        ],
      });
    });

    it('returns FUNDING loans when the Admin requests the all-lifecycle scope', async () => {
      const query = {
        select: jest.fn(),
        sort: jest.fn(),
        skip: jest.fn(),
        limit: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue([
          {
            id: 'loan-funding-1',
            amount: toDecimal128(10_000_000),
            fundedAmount: toDecimal128(2_000_000),
            termMonths: 12,
            loanProductId: 99,
            status: 'FUNDING',
          },
          {
            id: 'loan-assessment-retry',
            status: 'CREDIT_ASSESSMENT',
            aiScoringStatus: 'RETRY_REQUIRED',
            aiRiskLevel: 'LOW',
            aiRiskScore: 23,
            aiProbabilityOfDefault: 0.03,
          },
        ]),
      };
      query.select.mockReturnValue(query);
      query.sort.mockReturnValue(query);
      query.skip.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      query.lean.mockReturnValue(query);
      loanModel.find.mockReturnValue(query);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });
      fineractService.listLoanProducts.mockResolvedValue([]);

      const result: any = await service.getReviewableLoans({
        page: 1,
        limit: 20,
        reviewScope: 'ALL',
      } as any);

      expect(loanModel.find).toHaveBeenCalledWith({});
      expect(result.items).toEqual([
        expect.objectContaining({ id: 'loan-funding-1', status: 'FUNDING' }),
        expect.objectContaining({
          id: 'loan-assessment-retry',
          aiScoringStatus: 'RETRY_REQUIRED',
          aiRiskLevel: null,
          aiRiskScore: null,
          aiProbabilityOfDefault: null,
        }),
      ]);
    });

    it('filters the completed group before counting and paginating staff loans', async () => {
      const query = {
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      };
      loanModel.find.mockReturnValue(query);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(21),
      });
      fineractService.listLoanProducts.mockResolvedValue([]);

      const result = await service.getReviewableLoans({
        page: 2,
        limit: 10,
        reviewScope: 'ALL',
        statusGroup: 'COMPLETED',
        aiRiskLevel: 'LOW',
      });

      const filter = {
        aiRiskLevel: 'LOW',
        aiScoringStatus: 'COMPLETED',
        $and: [{ status: { $in: ['COMPLETED'] } }],
      };
      expect(loanModel.find).toHaveBeenCalledWith(filter);
      expect(loanModel.countDocuments).toHaveBeenCalledWith(filter);
      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);
      expect(result).toMatchObject({ total: 21, totalPages: 3 });
    });

    it('keeps the needs-review scope limited to pending human decisions', async () => {
      const query = {
        select: jest.fn(),
        sort: jest.fn(),
        skip: jest.fn(),
        limit: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue([]),
      };
      query.select.mockReturnValue(query);
      query.sort.mockReturnValue(query);
      query.skip.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      query.lean.mockReturnValue(query);
      loanModel.find.mockReturnValue(query);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });
      fineractService.listLoanProducts.mockResolvedValue([]);

      await service.getReviewableLoans({
        page: 1,
        limit: 20,
        reviewScope: 'NEEDS_REVIEW',
      } as any);

      const filter = loanModel.find.mock.calls[0][0];
      expect(filter.$and).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            $or: expect.arrayContaining([{ requiresHumanDecision: true }]),
          }),
          expect.objectContaining({
            $or: expect.arrayContaining([{ decisionOutcome: 'PENDING' }]),
          }),
        ]),
      );
      expect(filter).not.toHaveProperty('status', 'FUNDING');
    });
  });

  describe('Funding lifecycle identifier ownership', () => {
    const publicLoanId = 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269';

    it('opens funding by public Loan.id while keeping Mongo _id internal', async () => {
      const mongoLoanId = new Types.ObjectId();
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: mongoLoanId,
        id: publicLoanId,
        status: 'FUNDING',
        fundedAmount: toDecimal128(0),
      });

      const result = await service.openFunding(publicLoanId, 'staff-1');

      expect(result.status).toBe('FUNDING');
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        { id: publicLoanId, status: 'FUNDING', fundingStartedAt: null },
        { $set: expect.objectContaining({
          status: 'FUNDING',
          fundedAmount: toDecimal128(0),
          fundingDurationDays: 30,
          fundingStartedAt: expect.any(Date),
          fundingExpiresAt: expect.any(Date),
        }) },
        { returnDocument: 'after' },
      );
      expect(auditLogsModel.create).toHaveBeenCalledWith({
        action: 'LOAN_FUNDING_OPENED',
        actorUserId: 'staff-1',
        result: 'SUCCESS',
        targetId: publicLoanId,
        targetType: 'LOAN',
      });
    });

    it('returns a domain error for an unknown public Loan.id without an ObjectId cast', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await expect(
        service.openFunding(publicLoanId, 'staff-1'),
      ).rejects.toThrow(AppException);
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        { id: publicLoanId, status: 'FUNDING', fundingStartedAt: null },
        expect.any(Object),
        { returnDocument: 'after' },
      );
      expect(auditLogsModel.create).not.toHaveBeenCalled();
    });

    it('keeps the APPROVED lifecycle guard on repeated funding requests', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await expect(
        service.openFunding(publicLoanId, 'staff-1'),
      ).rejects.toThrow(AppException);
    });

    it('exposes the public Loan.id in the investor marketplace without Mongo _id', async () => {
      const marketplaceQuery = {
        select: jest.fn(),
        sort: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue([
          {
            _id: new Types.ObjectId(),
            id: publicLoanId,
            amount: toDecimal128(1000000),
            fundedAmount: toDecimal128(250000),
          },
        ]),
      };
      marketplaceQuery.select.mockReturnValue(marketplaceQuery);
      marketplaceQuery.sort.mockReturnValue(marketplaceQuery);
      marketplaceQuery.lean.mockReturnValue(marketplaceQuery);
      loanModel.find.mockReturnValue(marketplaceQuery);

      const [marketplaceLoan] = await service.marketplace();

      expect(marketplaceQuery.select).toHaveBeenCalledWith(
        expect.stringContaining('id'),
      );
      expect(marketplaceLoan.id).toBe(publicLoanId);
      expect(marketplaceLoan).not.toHaveProperty('_id');
    });
  });

  describe('previewRepayment', () => {
    it('calculates a stateless preview without creating a Mongo Loan', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: '42', externalId: 'user-1' });
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct },
      ]);
      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalRepaymentExpected: 11_000_000,
        periods: [],
      });

      const preview = await service.previewRepaymentFromInput('user-1', {
        loanProductId: 99,
        amount: 10_000_000,
        termMonths: 12,
        requestedInterestRate: 1.5,
        purpose: 'Education',
      });

      expect(preview.draftId).toBeNull();
      expect(fineractService.calculateLoanSchedule).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 42,
          productId: 99,
          principal: 10_000_000,
        }),
      );
      expect(loanModel.findOne).not.toHaveBeenCalled();
      expect(loanModel.create).not.toHaveBeenCalled();
    });

    it('resolves the Fineract client and includes its clientId in schedule requests', async () => {
      loanModel.findOne.mockResolvedValue({
        id: '682b84e8-7ca1-4313-ba05-8be42550f719',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        loanProductId: 1,
        amount: toDecimal128(10_000_000),
        annualInterestRate: toDecimal128(18),
        acceptedInterestRatePerPeriod: toDecimal128(1.5),
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        expectedDisbursementDate: new Date('2026-08-12'),
      });
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: '42', externalId: 'user-1' });
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, id: 1 },
      ]);
      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalRepaymentExpected: 11_000_000,
        periods: [],
      });

      const preview = await service.previewRepayment(
        'user-1',
        '682b84e8-7ca1-4313-ba05-8be42550f719',
      );

      expect(preview.draftId).toBe('682b84e8-7ca1-4313-ba05-8be42550f719');
      expect(fineractService.findClient).toHaveBeenCalledWith('user-1');
      expect(
        fineractService.calculateLoanSchedule.mock.calls[0][0].clientId,
      ).toBe(42);
    });

    it('calculates platform fee from policy and keeps it outside scheduled repayments', async () => {
      loanModel.findOne.mockResolvedValue({
        id: 'fee-preview',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        loanProductId: 1,
        amount: toDecimal128(10_000_000),
        annualInterestRate: toDecimal128(18),
        acceptedInterestRatePerPeriod: toDecimal128(1.5),
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        expectedDisbursementDate: new Date('2026-08-12'),
      });
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: '42', externalId: 'user-1' });
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          id: 1,
          charges: [
            {
              id: 7,
              name: 'P2P Platform Service Fee',
              amount: 1,
              penalty: false,
              chargeTimeType: { id: 1, code: 'chargeTimeType.disbursement' },
              chargeCalculationType: {
                id: 2,
                code: 'chargeCalculationType.percent.of.amount',
              },
            },
          ],
        },
      ]);
      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalFeeChargesCharged: 100_000,
        totalRepaymentExpected: 11_100_000,
        periods: [],
      });

      const preview = await service.previewRepayment('user-1', 'fee-preview');
      const request = fineractService.calculateLoanSchedule.mock.calls[0][0];

      expect(request.charges ?? []).toEqual([]);
      expect(preview.platformFee).toBe(120_000);
      expect(preview.netDisbursementAmount).toBe(9_880_000);
      expect(preview.totalFees).toBe(220_000);
      expect(preview.totalCost).toBe(1_220_000);
      expect(preview.totalRepayment).toBe(11_100_000);
      expect(preview.totalRepayment).not.toBe(11_220_000);

      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalFeeChargesCharged: 200_000,
        totalRepaymentExpected: 11_200_000,
        periods: [],
      });
      const changedPreview = await service.previewRepayment(
        'user-1',
        'fee-preview',
      );
      expect(changedPreview.previewFingerprint).not.toBe(
        preview.previewFingerprint,
      );
    });

    it('uses identical canonical schedule input for preview and submit', async () => {
      const loan = {
        id: 'canonical-schedule',
        _id: 'canonical-schedule',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: 'PERSONAL',
        loanProductId: 1,
        amount: toDecimal128(10_000_000),
        annualInterestRate: toDecimal128(18),
        acceptedInterestRatePerPeriod: toDecimal128(1.5),
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        expectedDisbursementDate: new Date('2026-08-12'),
      } as any;
      const product = {
        ...sampleFineractProduct,
        id: 1,
        transactionProcessingStrategyCode: 'mifos-standard-strategy',
      };
      const schedule = {
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalRepaymentExpected: 11_000_000,
        periods: [],
      };

      loanModel.findOne.mockResolvedValue(loan);
      fineractService.findClient = jest.fn().mockResolvedValue({ id: '42' });
      fineractService.listLoanProducts.mockResolvedValue([product]);
      fineractService.calculateLoanSchedule.mockResolvedValue(schedule);
      const preview = await service.previewRepayment(
        'user-1',
        'canonical-schedule',
      );
      loan.acceptedRepaymentPreview = preview;

      loan.applicationSignatureStatus = 'SIGNED';
      loan.currentApplicationContractId = 'application-contract-v1';
      loan.currentApplicationContractVersion = 1;
      loan.signedApplicationContractHash = 'application-contract-hash';
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          documentHash: 'application-contract-hash',
          previewFingerprint: preview.previewFingerprint,
          termsSnapshot: {
            amount: 10_000_000,
            annualInterestRate: 18,
            termMonths: 12,
            platformFeeSnapshot: preview.platformFeeSnapshot,
            earlySettlementPolicy: preview.earlySettlementPolicy,
          },
          version: 1,
        }),
      });

      jest.spyOn(service, 'checkEligibility').mockResolvedValue({
        eligible: true,
        reasons: [],
      });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
      loanModel.findOneAndUpdate.mockResolvedValue({
        ...loan,
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        submittedAt: new Date(),
      });
      jest.spyOn(service, 'executeAiScoring').mockResolvedValue(undefined);

      await service.submitLoan('user-1', 'canonical-schedule', {
        previewFingerprint: preview.previewFingerprint,
      });

      const calls = fineractService.calculateLoanSchedule.mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[0][0]).toEqual(calls[1][0]);
      expect(calls[0][0]).toEqual(
        expect.objectContaining({
          clientId: 42,
          transactionProcessingStrategyCode: 'mifos-standard-strategy',
          interestRateFrequencyType: 2,
          interestRatePerPeriod: 1.5,
          expectedDisbursementDate: '2026-08-12',
        }),
      );
    });
  });

  describe('Phase 10 - Fineract Loan Provisioning', () => {
    const loanId = 'loan-1';
    const borrowerId = 'user-1';

    let mockLoan: any;
    let mockProduct: any;

    beforeEach(() => {
      mockLoan = {
        _id: loanId,
        id: loanId,
        borrowerId,
        status: 'FUNDED',
        amount: toDecimal128(5000000),
        currency: 'VND',
        fundedAmount: toDecimal128(5000000),
        loanProductId: 1,
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        productRepaymentEvery: 1,
        productInterestRatePerPeriod: toDecimal128(10),
        productRepaymentFrequencyType: 'repaymentFrequency.periodMonths',
        productInterestRateFrequencyType: 'interest.month',
        productAmortizationType: 'amortization.equal',
        productInterestType: 'interest.decliningBalance',
        fineractProvisioningStatus: null,
        fineractLoanId: null,
        save: jest.fn().mockResolvedValue(true),
      };

      mockProduct = {
        id: 1,
        repaymentFrequencyType: {
          id: 2,
          code: 'repaymentFrequency.periodMonths',
        },
        interestRateFrequencyType: { id: 2, code: 'interest.month' },
        amortizationType: { id: 1, code: 'amortization.equal' },
        interestType: { id: 0, code: 'interest.decliningBalance' },
        currency: { code: 'VND' },
      };

      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockImplementation(() => Promise.resolve(mockLoan)),
      });

      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockImplementation(() =>
          Promise.resolve({
            ...mockLoan,
            fineractProvisioningStatus: 'PROVISIONING',
            save: mockLoan.save,
          }),
        ),
      });

      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
      });

      fineractService.findClient = jest.fn().mockResolvedValue({ id: 100 });
      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue(null);
      fineractService.listLoanProducts = jest
        .fn()
        .mockResolvedValue([mockProduct]);
      fineractService.createLoan = jest.fn().mockResolvedValue({
        loanId: 200,
        loanAccountNo: 'LN-200',
      });
    });

    it('1. FUNDED + ACTIVE Contract provisions successfully', async () => {
      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('200');
      expect(result.fineractProvisioningStatus).toBe('PROVISIONED');
      expect(fineractService.createLoan).toHaveBeenCalled();
    });

    it('2. Contract missing -> reject', async () => {
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'An ACTIVE contract is required',
      );
    });

    it('3. Contract PENDING -> reject', async () => {
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ status: 'PENDING' }),
      });
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'An ACTIVE contract is required',
      );
    });

    it('4. non-FUNDED Loan -> reject', async () => {
      mockLoan.status = 'APPROVED';
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'must be in FUNDED state',
      );
    });

    it('5. fundedAmount != amount -> reject', async () => {
      mockLoan.fundedAmount = toDecimal128(4000000);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Funding integrity check failed',
      );
    });

    it('6. missing Fineract Client -> proper error', async () => {
      fineractService.findClient = jest.fn().mockResolvedValue(null);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'linked Fineract Client',
      );
    });

    it('7. accepted principal used', async () => {
      await service.provisionFineractLoan(loanId);
      const createPayload = fineractService.createLoan.mock.calls[0][0];
      expect(createPayload.principal).toBe(5000000);
    });

    it('provisions the signed 24-period term within the product range despite a 12-period default', async () => {
      mockProduct.numberOfRepayments = 12;
      mockProduct.minNumberOfRepayments = 3;
      mockProduct.maxNumberOfRepayments = 36;
      mockLoan.termMonths = 24;
      mockLoan.expectedNumberOfRepayments = 24;

      await expect(service.provisionFineractLoan(loanId)).resolves.toMatchObject({
        fineractProvisioningStatus: 'PROVISIONED',
      });
      expect(fineractService.createLoan).toHaveBeenCalledWith(
        expect.objectContaining({ loanTermFrequency: 24, numberOfRepayments: 24 }),
      );
    });

    it.each([2, 37])('rejects %i signed periods outside the current product range', async (periods) => {
      mockProduct.numberOfRepayments = 12;
      mockProduct.minNumberOfRepayments = 3;
      mockProduct.maxNumberOfRepayments = 36;
      mockLoan.termMonths = periods;
      mockLoan.expectedNumberOfRepayments = periods;

      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Core product terms have changed incompatibly',
      );
      expect(fineractService.createLoan).not.toHaveBeenCalled();
    });

    it('attaches the signed backend fee to Fineract as an exact flat disbursement charge', async () => {
      mockLoan.acceptedPlatformFee = toDecimal128(1_500_000);
      mockLoan.platformFeePolicyVersion = 4;
      mockProduct.charges = [{
        id: 1,
        name: 'P2P Platform Service Fee',
        amount: 1,
        chargeTimeType: { id: 1 },
        chargeCalculationType: { id: 2 },
        chargePaymentMode: { id: 0 },
        penalty: false,
      }];
      await service.provisionFineractLoan(loanId);
      expect(fineractService.createLoan.mock.calls[0][0].charges).toContainEqual({
        chargeId: 1,
        amount: 1_500_000,
        chargeTimeType: 1,
        chargeCalculationType: 1,
        chargePaymentMode: 0,
        externalId: 'PLATFORM_FEE:loan-1:CHARGE',
      });
    });

    it('11. current Product change does not silently change payload (rejects instead)', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...mockProduct,
          interestType: { id: 1, code: 'interest.flat' }, // Changed in core!
        },
      ]);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Core product terms have changed incompatibly',
      );
    });

    it('16. duplicate API retry -> same Fineract Loan (findLoanByExternalId)', async () => {
      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue({
        id: 300,
        accountNo: 'LN-300',
      });
      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('300');
      expect(fineractService.createLoan).not.toHaveBeenCalled();
    });

    it('17. concurrent provisioning -> one core Loan', async () => {
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null), // Lock fail
      });
      loanModel.findOne
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue(mockLoan),
        })
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue({
            ...mockLoan,
            fineractProvisioningStatus: 'PROVISIONING',
          }),
        });
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Loan is currently being provisioned by another process',
      );
    });

    it('18. crash-after-core-create reconciliation -> no duplicate createLoan', async () => {
      // Simulate: Mongo = PROVISIONING, Fineract = EXISTS
      mockLoan.fineractProvisioningStatus = 'PROVISIONING';
      mockLoan.fineractProvisioningAttemptAt = new Date(Date.now() - 100000); // stale

      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue({
        id: 123,
        accountNo: 'LN-123',
      });

      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('123');
      expect(fineractService.createLoan).not.toHaveBeenCalled();
    });

    it('19. stale PROVISIONING + no core resource -> safe retry', async () => {
      // Simulate: Mongo = PROVISIONING, Fineract = DOES NOT EXIST
      mockLoan.fineractProvisioningStatus = 'PROVISIONING';
      mockLoan.fineractProvisioningAttemptAt = new Date(Date.now() - 100000); // stale

      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue(null);

      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('200');
      expect(fineractService.createLoan).toHaveBeenCalledTimes(1);
    });

    it('20. currency mismatch blocked', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...mockProduct,
          currency: { code: 'USD' }, // Changed in core!
        },
      ]);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Core product currency does not match accepted loan currency',
      );
    });
  });

  describe('PHASE 11 - Disbursement', () => {
    let mockLoan: any;
    const loanId = 'loan-2';

    beforeEach(() => {
      mockLoan = {
        _id: loanId,
        id: loanId,
        borrowerId: 'borrower-1',
        status: 'FUNDED',
        amount: toDecimal128(5000000),
        currency: 'VND',
        fundedAmount: toDecimal128(5000000),
        loanProductId: 1,
        termMonths: 12,
        expectedDisbursementDate: new Date('2026-08-10'),
        receivingAccountId: 'acc-1',
        fineractLoanId: 'core-loan-1',
        fineractProvisioningStatus: 'PROVISIONED',
        fineractDisbursementStatus: null,
        save: jest.fn().mockResolvedValue(true),
      };

      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockImplementation(() => Promise.resolve(mockLoan)),
      });

      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockImplementation(() =>
          Promise.resolve({
            ...mockLoan,
            fineractDisbursementStatus: 'DISBURSING',
            save: mockLoan.save,
          }),
        ),
      });

      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ status: 'ACTIVE', type: 'LOAN' }),
      });

      fineractService.findClient = jest.fn().mockResolvedValue({ id: 100 });
      fineractService.verifySavingsAccountOwnership = jest
        .fn()
        .mockResolvedValue(true);

      fineractService.getLoan = jest.fn().mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.submitted.and.pending.approval' },
        principal: 5000000,
        summary: { principalOutstanding: 5000000 },
      });

      fineractService.approveLoan = jest
        .fn()
        .mockResolvedValue({ success: true });
      fineractService.disburseLoan = jest
        .fn()
        .mockResolvedValue({ success: true });
    });

    it('1. missing Contract -> reject', async () => {
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('An ACTIVE contract is required');
    });

    it('2. fundedAmount mismatch -> reject', async () => {
      mockLoan.fundedAmount = toDecimal128(4000000);
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('Funding integrity check failed');
    });

    it('3. Fineract pending approval -> approve then disburse', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValueOnce({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.submitted.and.pending.approval' },
        summary: { principalOutstanding: 5000000 },
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });
      const result = await service.disburseFineractLoan(loanId, 'staff-1');
      expect(fineractService.approveLoan).toHaveBeenCalled();
      expect(fineractService.disburseLoan).toHaveBeenCalled();
      expect(result.status).toBe('ACTIVE');
      expect(result.fineractDisbursementStatus).toBe('DISBURSED');
      expect(notificationService.create).toHaveBeenCalled();
    });

    it('4. Fineract already approved -> skip approve, disburse', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValueOnce({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.approved' },
        summary: { principalOutstanding: 5000000 },
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });
      await service.disburseFineractLoan(loanId, 'staff-1');
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).toHaveBeenCalled();
    });

    it('5. Fineract already disbursed -> reconcile only', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });
      await service.disburseFineractLoan(loanId, 'staff-1');
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
      expect(mockLoan.save).toHaveBeenCalled();
    });

    it('6. concurrent requests -> <=1 disburse call', async () => {
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });
      loanModel.findOne
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue(mockLoan),
        })
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue({
            ...mockLoan,
            fineractDisbursementStatus: 'DISBURSING',
          }),
        });
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('Loan is currently being disbursed by another process');
    });

    it('7. stale DISBURSING recovers', async () => {
      mockLoan.fineractDisbursementStatus = 'DISBURSING';
      mockLoan.fineractDisbursementAttemptAt = new Date(Date.now() - 100000);
      fineractService.getLoan.mockReset();

      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });

      const result = await service.disburseFineractLoan(loanId, 'staff-1');
      expect(result.fineractDisbursementStatus).toBe('DISBURSED');
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
    });

    it('8. missing Fineract outstanding does NOT silently use Loan.amount', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: {}, // Missing principalOutstanding
      });
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('Fineract servicing outstanding is unavailable');
    });

    it('9. post-payment mock outstanding decreases, original amount unchanged', async () => {
      mockLoan.amount = toDecimal128(5000000);

      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 4000000 },
      });

      const result = await service.disburseFineractLoan(loanId, 'staff-1');

      expect(result.amount.toString()).toBe('5000000.00');
      expect(result.outstandingPrincipal.toString()).toBe('4000000.00');
    });
  });

  describe('PHASE 11B - Disbursement approval orchestration', () => {
    const loanId = 'loan-disbursement-approval';
    const buildLoan = (overrides: Record<string, unknown> = {}) => ({
      id: loanId,
      _id: loanId,
      borrowerId: 'borrower-1',
      status: 'FUNDED',
      amount: toDecimal128(50_000_000),
      fundedAmount: toDecimal128(50_000_000),
      currency: 'VND',
      applicationSignatureStatus: 'SIGNED',
      signedApplicationContractHash: 'application-hash',
      disbursementDecisionMode: null,
      disbursementApprovalStatus: null,
      disbursementStatus: null,
      ...overrides,
    });

    const finalAgreement = {
      scope: 'FUNDED',
      status: 'ACTIVE',
      finalizedAt: new Date(),
      borrowerAcceptance: { signatureId: 'borrower-signature' },
      investorAcceptanceIds: ['acceptance-1'],
      investorAcceptancesSnapshot: [{ acceptanceId: 'acceptance-1', amount: 50_000_000 }],
    };

    it('restores the completed DEV custody transfer once using the original provider key', async () => {
      const funding = {
        type: 'INVESTMENT_FUNDING',
        status: 'COMPLETED',
        fromUserId: 'investor-1',
        fromSavingsAccountId: 'dev-savings-before-restart',
        toSavingsAccountId: 'dev-settlement-savings',
        amount: toDecimal128(50_000_000),
        currency: 'VND',
        providerReference: 'dev-transfer-original',
        providerExternalReference: 'funding-original',
        fineractTransactionId: 'funding-original',
      };
      const query = {
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([funding]),
      };
      const find = jest.fn().mockReturnValue(query);
      Object.assign(service, {
        financialMovementModel: { find },
        banking: {
          getDefaultBankAccount: jest.fn().mockResolvedValue({ id: 'dev-savings-recreated' }),
        },
      });
      fineractService.isDevelopmentProvider = jest.fn().mockReturnValue(true);
      fineractService.getSettlementSavingsAccountId = jest.fn().mockReturnValue('dev-settlement-savings');
      fineractService.getSavingsAccount = jest.fn().mockImplementation(async (id: string) => ({
        id,
        clientId: id === 'dev-settlement-savings' ? 'settlement-client' : 'investor-client',
      }));
      const transfer = { providerReference: 'dev-transfer-replayed' };
      fineractService.findSavingsTransfer = jest.fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValue(transfer);
      fineractService.transferSavingsFunds = jest.fn().mockResolvedValue(transfer);

      await expect((service as any).restoreDevelopmentCustodyFunding(buildLoan())).resolves.toBe(true);
      await expect((service as any).restoreDevelopmentCustodyFunding(buildLoan())).resolves.toBe(false);
      expect(fineractService.transferSavingsFunds).toHaveBeenCalledTimes(1);
      expect(fineractService.transferSavingsFunds).toHaveBeenCalledWith(expect.objectContaining({
        amount: 50_000_000,
        externalReference: 'funding-original',
        fromSavingsAccountId: 'dev-savings-recreated',
        toSavingsAccountId: 'dev-settlement-savings',
      }));

      query.exec.mockResolvedValue([funding, { type: 'BORROWER_DISBURSEMENT' }]);
      await expect((service as any).restoreDevelopmentCustodyFunding(buildLoan())).resolves.toBe(false);
      fineractService.isDevelopmentProvider.mockReturnValue(false);
      find.mockClear();
      await expect((service as any).restoreDevelopmentCustodyFunding(buildLoan())).resolves.toBe(false);
      expect(find).not.toHaveBeenCalled();
      expect(fineractService.transferSavingsFunds).toHaveBeenCalledTimes(1);
    });

    beforeEach(() => {
      const loan = buildLoan();
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(loan),
      });
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...loan,
          disbursementDecisionMode: 'MANUAL',
          disbursementApprovalStatus: 'PENDING',
          disbursementStatus: 'PENDING',
          disbursementThresholdSnapshot: toDecimal128(30_000_000),
        }),
      });
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(finalAgreement),
      });
      fineractService.findClient = jest.fn().mockResolvedValue({ id: 'client-1' });
      fineractService.verifySavingsAccountOwnership = jest.fn().mockResolvedValue(true);
      fineractService.getSavingsAccount = jest.fn().mockImplementation((id: string) =>
        Promise.resolve({
          id,
          active: true,
          status: 'ACTIVE',
          currencyCode: 'VND',
          availableBalance: 100_000_000,
          clientId: id === 'settlement-1' ? 'settlement-client' : 'client-1',
        }),
      );
    });

    it('automatically starts disbursement regardless of loan amount', async () => {
      const automatic = {
        ...buildLoan(),
        disbursementDecisionMode: 'AUTO',
        disbursementApprovalStatus: 'AUTO_APPROVED',
        disbursementStatus: 'PENDING',
      };
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(automatic),
      });
      const execute = jest
        .spyOn(service as any, 'executeDisbursement')
        .mockResolvedValue(automatic);

      const result = await service.evaluateDisbursementPolicy(loanId);
      expect(result.disbursementDecisionMode).toBe('AUTO');
      expect(result.disbursementApprovalStatus).toBe('AUTO_APPROVED');
      expect(execute).toHaveBeenCalledWith(loanId, 'SYSTEM');
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ id: loanId }),
        expect.objectContaining({
          $set: expect.objectContaining({
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
          }),
        }),
        expect.any(Object),
      );
    });

    it('rejects the retired manual approval operation', async () => {
      await expect(
        service.approveDisbursement(loanId, 'staff-1'),
      ).rejects.toThrow('Manual disbursement approval has been retired');
    });

    it('auto-approves strictly below the default threshold and delegates to one executor', async () => {
      const loan = buildLoan({ amount: toDecimal128(5_000_000), fundedAmount: toDecimal128(5_000_000) });
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(loan),
      });
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...finalAgreement,
          investorAcceptancesSnapshot: [{ acceptanceId: 'acceptance-1', amount: 5_000_000 }],
        }),
      });
      const autoApproved = {
        ...loan,
        disbursementDecisionMode: 'AUTO',
        disbursementApprovalStatus: 'AUTO_APPROVED',
        disbursementStatus: 'PENDING',
      };
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(autoApproved),
      });
      const execute = jest
        .spyOn(service as any, 'executeDisbursement')
        .mockResolvedValue(autoApproved);

      const result = await service.evaluateDisbursementPolicy(loanId);
      expect(result.disbursementDecisionMode).toBe('AUTO');
      expect(result.disbursementApprovalStatus).toBe('AUTO_APPROVED');
      expect(execute).toHaveBeenCalledWith(loanId, 'SYSTEM');
    });
  });

  describe('PHASE 12 - Active Servicing & Repayment', () => {
    let mockLoan: any;
    const loanId = 'loan-3';

    beforeEach(() => {
      mockLoan = {
        _id: loanId,
        id: loanId,
        borrowerId: 'borrower-1',
        status: 'ACTIVE',
        amount: toDecimal128(5000000),
        currency: 'VND',
        fineractLoanId: 'core-loan-1',
        outstandingPrincipal: toDecimal128(4000000),
        save: jest.fn().mockResolvedValue(true),
      };

      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockLoan),
      });

      loanModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });

      fineractService.getLoan = jest.fn().mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 3300000 },
      });

      fineractService.repayLoan = jest
        .fn()
        .mockResolvedValue({ success: true });
    });

    it('normalizes the official Fineract schedule and exposes the next due installment', async () => {
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        repaymentSchedule: {
          periods: [
            {
              period: 1,
              dueDate: [2099, 1, 15],
              principalDue: 900000,
              interestDue: 100000,
              totalDueForPeriod: 1000000,
            },
            {
              period: 2,
              dueDate: [2099, 2, 15],
              principalDue: 1000000,
              interestDue: 80000,
              totalDueForPeriod: 1080000,
            },
          ],
        },
      });

      const result = await service.getOfficialRepaymentSchedule(
        loanId,
        'borrower-1',
      );

      expect(result).toMatchObject({
        repaymentType: 'INSTALLMENT',
        totalPrincipal: 1900000,
        totalInterest: 180000,
        totalRepayment: 2080000,
        remainingTotal: 2080000,
        nextInstallment: expect.objectContaining({
          installmentNumber: 1,
          remainingTotal: 1000000,
          status: 'DUE',
        }),
      });
      expect(result.installments[1].status).toBe('PENDING');
    });

    it('derives the repayment amount from the requested official installment', async () => {
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        repaymentSchedule: {
          periods: [{
            period: 1,
            dueDate: [2099, 1, 15],
            principalDue: 900000,
            interestDue: 100000,
            totalDueForPeriod: 1000000,
          }],
        },
      });

      await expect(
        service.getRepaymentAmountForInstallment(loanId, 'borrower-1', 1),
      ).resolves.toMatchObject({ amount: 1000000 });
    });

    it('1. Payment Idempotency Test', async () => {
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          userId: 'borrower-1',
          loanId,
          type: 'REPAYMENT',
          amount: toDecimal128(1000000),
          principalAmount: toDecimal128(900000),
          interestAmount: toDecimal128(100000),
          feeAmount: toDecimal128(0),
          penaltyAmount: toDecimal128(0),
          fineractRepaymentTransactionId: 'core-txn-1',
          repaymentMode: 'INSTALLMENT',
          externalReference: 'ABC',
          status: 'COMPLETED',
        }),
      });

      const result = await service.repayFineractLoan(
        loanId,
        'borrower-1',
        1000000,
        'ABC',
      );
      expect(result.status).toBe('COMPLETED');
      expect(fineractService.repayLoan).not.toHaveBeenCalled(); // No second payment
    });

    it('2. Post-Payment Outstanding Test', async () => {
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await service.repayFineractLoan(loanId, 'borrower-1', 1000000, 'XYZ');

      expect(fineractService.repayLoan).toHaveBeenCalledWith(
        'core-loan-1',
        expect.objectContaining({
          transactionAmount: 1000000,
          externalId: expect.stringMatching(/^repay:[a-f0-9]{64}$/),
        }),
      );

      expect(mockLoan.amount.toString()).toBe('5000000.00'); // Assuming it was 5000000.00 Decimal128
      expect(mockLoan.outstandingPrincipal.toString()).toBe('3300000.00');
    });

    it('continues to accept repayments for defaulted loans', async () => {
      mockLoan.status = 'OVERDUE';
      mockLoan.repaymentStatus = 'DEFAULTED';
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await service.repayFineractLoan(
        loanId,
        'borrower-1',
        1_000_000,
        'defaulted-repayment-1',
      );

      expect(fineractService.repayLoan).toHaveBeenCalledWith(
        'core-loan-1',
        expect.objectContaining({ transactionAmount: 1_000_000 }),
      );
    });

    it('3. Full Repayment Test', async () => {
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.closed.obligations.met' },
        summary: { principalOutstanding: 0 },
      });

      await service.repayFineractLoan(loanId, 'borrower-1', 4000000, 'QWE');

      expect(mockLoan.outstandingPrincipal.toString()).toBe('0.00');
      expect(mockLoan.status).toBe('COMPLETED');
    });

    it('4. OVERDUE test', async () => {
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.overdue' },
        summary: { principalOutstanding: 4000000 },
      });

      await service.syncLoanServicing(loanId);

      expect(mockLoan.status).toBe('OVERDUE');
    });

    it('5. CURE test', async () => {
      mockLoan.status = 'OVERDUE';
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 3000000, daysInArrears: 0 },
      });

      const mockProfile = { debtGroup: 3, save: jest.fn() };
      profileModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockProfile),
      });

      loanModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue([{ fineractLoanId: 'core-loan-1' }]),
      });

      await service.syncLoanServicing(loanId);

      expect(mockLoan.status).toBe('ACTIVE');
      expect(mockProfile.debtGroup).toBe(1); // Since daysInArrears = 0 => group 1
      expect(mockProfile.save).toHaveBeenCalled();
    });

    it('blocks payoff while an overdue penalty is still NOT_READY', async () => {
      (service as any).syncLoanServicing = jest.fn().mockResolvedValue(undefined);
      (service as any).overdueServicing = {
        project: jest.fn().mockResolvedValue({ unpostedOverdueCharges: 1_482 }),
      };
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          fineractLoanId: 'core-loan-1',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        repaymentSchedule: { periods: [] },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn();

      await expect(
        service.getPayoffQuote(loanId, 'borrower-1'),
      ).rejects.toMatchObject({
        code: 'PAYOFF_NOT_AVAILABLE',
        response: expect.objectContaining({
          message: expect.stringContaining('NOT READY'),
        }),
      });
      expect(fineractService.getLoanForeclosureTemplate).not.toHaveBeenCalled();
    });

    it('uses the provider penalty portion in the payoff quote after reconciliation', async () => {
      (service as any).syncLoanServicing = jest.fn().mockResolvedValue(undefined);
      (service as any).overdueServicing = {
        project: jest.fn().mockResolvedValue({ unpostedOverdueCharges: 0, installments: [] }),
      };
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          fineractLoanId: 'core-loan-1',
          currency: 'VND',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 1_000_000 },
        repaymentSchedule: {
          periods: [{
            period: 1,
            dueDate: [2026, 1, 1],
            principalDue: 1_000_000,
            interestDue: 0,
            feeChargesDue: 0,
            penaltyChargesDue: 1_482,
            principalPaid: 0,
            interestPaid: 0,
            feeChargesPaid: 0,
            penaltyChargesPaid: 0,
            totalDueForPeriod: 1_001_482,
          }],
        },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn();
      fineractService.getLoanForeclosureTemplate.mockResolvedValue({
        amount: 1_001_482,
        principalPortion: 1_000_000,
        interestPortion: 0,
        feeChargesPortion: 0,
        penaltyChargesPortion: 1_482,
      });

      const quote = await service.getPayoffQuote(loanId, 'borrower-1');

      expect(quote.lateFees).toBe(1_482);
      expect(quote.unclassifiedOverdueCharges).toBe(1_482);
      expect(quote.overduePrincipalInterest).toBeNull();
      expect(quote.lateInterestOnUnpaidInterest).toBeNull();
      expect(quote.violationPenalty).toBeNull();
      expect(quote.totalPayoffAmount).toBe(1_001_482);
      expect(fineractService.getLoanForeclosureTemplate).toHaveBeenCalledWith(
        'core-loan-1',
        expect.objectContaining({ transactionDate: expect.any(String) }),
      );
    });

    it('uses the effective payoff date as the interest split cutoff', async () => {
      (service as any).syncLoanServicing = jest.fn().mockResolvedValue(undefined);
      (service as any).overdueServicing = {
        project: jest.fn().mockResolvedValue({ unpostedOverdueCharges: 0, installments: [] }),
      };
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          fineractLoanId: 'core-loan-1',
          currency: 'VND',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 1_000_000 },
        repaymentSchedule: {
          periods: [{
            period: 1,
            dueDate: [2026, 1, 15],
            principalDue: 1_000_000,
            interestDue: 120_000,
            feeChargesDue: 0,
            penaltyChargesDue: 0,
            principalPaid: 0,
            interestPaid: 0,
            feeChargesPaid: 0,
            penaltyChargesPaid: 0,
            totalDueForPeriod: 1_120_000,
          }],
        },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn().mockResolvedValue({
        amount: 1_015_000,
        principalPortion: 1_000_000,
        interestPortion: 15_000,
        feeChargesPortion: 0,
        penaltyChargesPortion: 0,
      });

      const quote = await service.getPayoffQuote(
        loanId,
        'borrower-1',
        '1 January 2026',
      );

      expect(quote.overdueInterest).toBe(0);
      expect(quote.accruedInterest).toBe(15_000);
      expect(fineractService.getLoanForeclosureTemplate).toHaveBeenCalledWith(
        'core-loan-1',
        { transactionDate: '1 January 2026' },
      );
    });

    it('rejects normal early settlement after a default snapshot is frozen', async () => {
      (service as any).syncLoanServicing = jest.fn().mockResolvedValue(undefined);
      (service as any).overdueServicing = {
        project: jest.fn().mockResolvedValue({
          unpostedOverdueCharges: 0,
          overdueType: 'DEFAULTED',
          installments: [],
        }),
      };
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          repaymentStatus: 'DEFAULTED',
          defaultedAt: new Date('2026-05-01T00:00:00.000Z'),
          fineractLoanId: 'core-loan-1',
          currency: 'VND',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 1_000_000 },
        repaymentSchedule: { periods: [] },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn().mockResolvedValue({
        amount: 1_001_482,
        principalPortion: 1_000_000,
        interestPortion: 0,
        feeChargesPortion: 0,
        penaltyChargesPortion: 1_482,
      });

      await expect(service.getPayoffQuote(loanId, 'borrower-1')).rejects.toMatchObject({
        code: 'EARLY_SETTLEMENT_NOT_ALLOWED_FOR_DEFAULTED_LOAN',
      });
      expect(fineractService.getLoanForeclosureTemplate).not.toHaveBeenCalled();
    });

    it('captures default debt once from the provider schedule during servicing sync', async () => {
      mockLoan.status = 'ACTIVE';
      mockLoan.overduePolicySnapshot = DEFAULT_OVERDUE_CONFIGURATION;
      mockLoan.overdueAccrualEffectiveAt = new Date('2026-01-01T00:00:00.000Z');
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.overdue' },
        summary: { principalOutstanding: 10_000_000 },
        repaymentSchedule: {
          periods: [{
            period: 1,
            dueDate: [2025, 12, 1],
            principalDue: 10_000_000,
            interestDue: 120_000,
            principalPaid: 0,
            interestPaid: 0,
            feeChargesDue: 5_000,
            feeChargesPaid: 1_000,
            penaltyChargesDue: 1_482,
            penaltyChargesPaid: 0,
          }],
        },
      });
      (service as any).overdueServicing = {
        configurationForLoan: jest.fn().mockResolvedValue(DEFAULT_OVERDUE_CONFIGURATION),
        reconcile: jest.fn().mockResolvedValue({
          repaymentStatus: 'DEFAULTED',
          overdueType: 'DEFAULTED',
          overdueDays: 302,
          overdueTier: { id: 'tier-5' },
          config: DEFAULT_OVERDUE_CONFIGURATION,
          remainingOverdueCharges: 1_482,
          installments: [{ lateInterestOnUnpaidInterest: 98 }],
        }),
      };

      await service.syncLoanServicing(loanId);

      expect(mockLoan.defaultedAt).toBeInstanceOf(Date);
      expect(mockLoan.defaultDebtSnapshot).toMatchObject({
        principalOutstanding: 10_000_000,
        normalInterestOutstanding: 120_000,
        penaltyOutstanding: 1_384,
        unpaidFees: 4_000,
      });
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ id: loanId }),
        expect.objectContaining({ $set: expect.objectContaining({ defaultDebtSnapshot: expect.any(Object) }) }),
        expect.any(Object),
      );
    });

    it('6. MULTIPLE LOAN MAX DEBT GROUP', async () => {
      const mockProfile = { debtGroup: 1, save: jest.fn() };
      profileModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockProfile),
      });

      loanModel.find.mockReturnValue({
        exec: jest
          .fn()
          .mockResolvedValue([
            { fineractLoanId: 'loan-A' },
            { fineractLoanId: 'loan-B' },
            { fineractLoanId: 'loan-C' },
          ]),
      });

      fineractService.getLoan.mockImplementation(async (fineractId: string) => {
        if (fineractId === 'loan-A') return { summary: { daysInArrears: 0 } }; // Group 1
        if (fineractId === 'loan-B') return { summary: { daysInArrears: 150 } }; // Group 3
        if (fineractId === 'loan-C') return { summary: { daysInArrears: 50 } }; // Group 2
        return null;
      });

      await service.recalculateBorrowerDebtGroup('borrower-1');

      expect(mockProfile.debtGroup).toBe(3); // Max is 3
    });

    it('7. DPD derived from repayment schedule when daysInArrears missing', async () => {
      const mockProfile = { debtGroup: 1, save: jest.fn() };
      profileModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockProfile),
      });

      loanModel.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue([{ fineractLoanId: 'loan-D' }]),
      });

      const today = new Date();
      const pastDate = new Date(today);
      pastDate.setDate(today.getDate() - 15); // 15 days overdue -> Group 2 (10-90)

      fineractService.getLoan.mockResolvedValue({
        repaymentSchedule: {
          periods: [
            {
              dueDate: [
                pastDate.getFullYear(),
                pastDate.getMonth() + 1,
                pastDate.getDate(),
              ],
              totalOutstandingForPeriod: 1000,
            },
          ],
        },
      });

      await service.recalculateBorrowerDebtGroup('borrower-1');

      expect(mockProfile.debtGroup).toBe(2);
    });
  });
});
