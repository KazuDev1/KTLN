import { buildDefaultDebtSnapshot } from './loan-default-debt';
import { calculateActualOutstandingPrincipal } from './loan.service';
import { ServiceUnavailableException } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';

import {
  createLoanFixture,
  baseUser,
  baseProfile,
  sampleFineractProduct,
} from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('Fineract principal-only repayment breakdown', () => {
  let service: Fixture['reconciliation'];
  beforeEach(async () => {
    const fixture = await createLoanFixture();
    service = fixture.reconciliation;
  });
  it('accepts omitted zero interest only when all explicit portions reconcile', () => {
    expect(
      service.extractRepaymentBreakdown({
        id: 203,
        amount: 22000000,
        principalPortion: 22000000,
      }),
    ).toMatchObject({ principal: 22000000, interest: 0, amount: 22000000 });
  });
  it('requires interest evidence when principal does not explain the amount', () => {
    expect(
      service.extractRepaymentBreakdown({
        id: 203,
        amount: 22000100,
        principalPortion: 22000000,
      }),
    ).toBeNull();
    expect(
      service.extractRepaymentBreakdown({ id: 203, amount: 22000000 }),
    ).toBeNull();
  });
});
describe('LoanService service', () => {
  let deps: Fixture['deps'];
  let service: Fixture['service'];
  let userModel: Fixture['userModel'];
  let profileModel: Fixture['profileModel'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let staffUserModel: Fixture['staffUserModel'];
  beforeEach(async () => {
    ({
      deps,
      service,
      userModel,
      profileModel,
      fineractService,
      loanModel,
      staffUserModel,
    } = await createLoanFixture());
  });
  it('keeps actual principal unchanged when no principal was paid', () => {
    expect(calculateActualOutstandingPrincipal(10_000_000, 0)).toBe(10_000_000);
    expect(calculateActualOutstandingPrincipal(10_000_000, 2_500_000)).toBe(
      7_500_000,
    );
  });

  it('builds a one-time default debt snapshot from provider balances', () => {
    const snapshot = buildDefaultDebtSnapshot(
      {
        summary: { principalOutstanding: 10_000_000 },
        repaymentSchedule: {
          periods: [
            {
              interestDue: 120_000,
              interestPaid: 0,
              feeChargesDue: 5_000,
              feeChargesPaid: 1_000,
              penaltyChargesDue: 1_482,
              penaltyChargesPaid: 0,
            },
            {
              dueDate: [2026, 6, 1],
              interestDue: 700_000,
              interestPaid: 0,
              feeChargesDue: 9_000,
              feeChargesPaid: 0,
              penaltyChargesDue: 0,
              penaltyChargesPaid: 0,
            },
          ],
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

    it('offers equal principal even when the declining product defaults to EMI', async () => {
      const product = {
        ...sampleFineractProduct,
        interestType: {
          id: 0,
          code: 'interestType.declining.balance',
          value: 'Declining Balance',
        },
      };
      fineractService.listLoanProducts.mockResolvedValue([product]);
      const [offer] = await service.listProducts('user-1');
      expect(offer.amortizationType).toBe('Equal principal');
      expect(product.amortizationType.id).toBe(1);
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
      jest
        .spyOn(deps.queries, 'mapReviewItems')
        .mockResolvedValue([
          reviewItem as Awaited<
            ReturnType<typeof deps.queries.mapReviewItems>
          >[number],
        ]);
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
});
