import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { LoanService } from './loan.service';
import { ReducingBalanceService } from './reducing-balance.service';
import { Loan } from './schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { FineractService } from '@modules/fineract/fineract.service';

describe('LoanService', () => {
  let service: LoanService;
  let userModel: any;
  let profileModel: any;
  let fineractService: any;

  beforeEach(async () => {
    userModel = {
      findOne: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };

    profileModel = {
      findOne: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };

    fineractService = {
      listLoanProducts: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoanService,
        { provide: getModelToken(Loan.name), useValue: {} },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(BorrowerProfile.name), useValue: profileModel },
        { provide: ReducingBalanceService, useValue: {} },
        { provide: FineractService, useValue: fineractService },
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
    creditScore: 400, // eligible
  };

  const sampleFineractProduct = {
    id: 99,
    name: 'Sample Fineract Product',
    shortName: 'SFP',
    description: 'A sample product',
    currency: { code: 'VND', name: 'Vietnamese Dong', decimalPlaces: 0 },
    principal: 10000,
    minPrincipal: 1000,
    maxPrincipal: 50000,
    numberOfRepayments: 12,
    minNumberOfRepayments: 6,
    maxNumberOfRepayments: 24,
    repaymentEvery: 1,
    repaymentFrequencyType: { id: 2, code: 'freq.month', value: 'Months' },
    interestRatePerPeriod: 1.5,
    minInterestRatePerPeriod: 1.0,
    maxInterestRatePerPeriod: 2.0,
    interestRateFrequencyType: { id: 2, code: 'interest.month', value: 'Per month' },
    amortizationType: { id: 1, code: 'amortization.equal', value: 'Equal installments' },
    interestType: { id: 1, code: 'interest.flat', value: 'Flat' },
    status: 'loanProduct.active',
    internalSecretFineractAccountingGLId: 'SECRET_GL_CODE_123', // should not leak
  };

  describe('listProducts', () => {
    beforeEach(() => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile });
    });

    it('1. Borrower l?y du?c danh sách products + 2. Fineract product du?c mapping dúng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([sampleFineractProduct]);

      const products = await service.listProducts('user-1');
      expect(products).toHaveLength(1);
      
      const p = products[0];
      expect(p.id).toBe(99);
      expect(p.name).toBe('Sample Fineract Product');
      expect(p.shortName).toBe('SFP');
    });

    it('3. principal min/default/max mapping dúng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([sampleFineractProduct]);
      const products = await service.listProducts('user-1');
      
      expect(products[0].principal).toEqual({
        default: 10000,
        min: 1000,
        max: 50000,
      });
    });

    it('4. interest configuration mapping dúng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([sampleFineractProduct]);
      const products = await service.listProducts('user-1');
      
      expect(products[0].interest).toEqual({
        default: 1.5,
        min: 1.0,
        max: 2.0,
      });
      expect(products[0].interestFrequencyType).toBe('Per month');
    });

    it('5. term configuration mapping dúng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([sampleFineractProduct]);
      const products = await service.listProducts('user-1');
      
      expect(products[0].term).toEqual({
        default: 12,
        min: 6,
        max: 24,
      });
      expect(products[0].termFrequencyType).toBe('Months');
    });

    it('6. currency mapping dúng', async () => {
      fineractService.listLoanProducts.mockResolvedValue([sampleFineractProduct]);
      const products = await service.listProducts('user-1');
      
      expect(products[0].currency).toEqual({
        code: 'VND',
        name: 'Vietnamese Dong',
        decimalPlaces: 0,
      });
    });

    it('7. repayment/amortization mapping dúng n?u response expose', async () => {
      fineractService.listLoanProducts.mockResolvedValue([sampleFineractProduct]);
      const products = await service.listProducts('user-1');
      
      expect(products[0].amortizationType).toBe('Equal installments');
      expect(products[0].interestType).toBe('Flat');
    });

    it('8. Fineract tr? empty list -> valid empty result', async () => {
      fineractService.listLoanProducts.mockResolvedValue([]);
      const products = await service.listProducts('user-1');
      
      expect(products).toEqual([]);
    });

    it('9. Fineract unavailable -> proper upstream/system error, KHÔNG fake []', async () => {
      fineractService.listLoanProducts.mockRejectedValue(new ServiceUnavailableException());
      await expect(service.listProducts('user-1')).rejects.toThrow(ServiceUnavailableException);
    });

    it('10. Investor/non-borrower -> blocked (returns empty list because not eligible)', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, roles: ['INVESTOR'] });
      // since the endpoint checks eligibility first, and returns [] if not eligible.
      
      const products = await service.listProducts('user-1');
      expect(products).toEqual([]);
      expect(fineractService.listLoanProducts).not.toHaveBeenCalled();
    });

    it('11. Raw sensitive/internal Fineract fields -> không xu?t hi?n trong API response', async () => {
      fineractService.listLoanProducts.mockResolvedValue([sampleFineractProduct]);
      const products = await service.listProducts('user-1');
      
      expect((products[0] as any).internalSecretFineractAccountingGLId).toBeUndefined();
      expect((products[0] as any).repaymentEvery).toBeUndefined(); // internal raw field omitted
    });
  });

  describe('checkEligibility', () => {
    it('1. BORROWER + VERIFIED + PIN + no severe debt + score >= 400 => eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 400 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
      expect(result.reasons).toHaveLength(0);
    });

    it('2. score = 322 => eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 322 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
    });

    it('3. score = 321 => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 321 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('CREDIT_SCORE_TOO_LOW');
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
      userModel.exec.mockResolvedValue({ ...baseUser, transactionPinHash: null });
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

    it('11. missing risk data => correct system/business behavior', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: null });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('RISK_DATA_UNAVAILABLE');
    });

    it('12. missing credit score => correct behavior', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: null });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('CREDIT_SCORE_UNAVAILABLE');
    });

    it('13. disabled user => correct behavior if applicable', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, status: 'BANNED' });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('ACCOUNT_NOT_ACTIVE');
    });

    it('14. user not found throws NotFoundException', async () => {
      userModel.exec.mockResolvedValue(null);

      await expect(service.checkEligibility('user-1')).rejects.toThrow(NotFoundException);
    });
  });
});
