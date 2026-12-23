import { RepaymentPreviewResponse } from './dto/repayment-preview.dto';
import { toDecimal128 } from '@common/utils/decimal.util';
import { ServiceUnavailableException } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';

import {
  createLoanFixture,
  baseUser,
  baseProfile,
  sampleFineractProduct,
} from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService draft', () => {
  let deps: Fixture['deps'];
  let service: Fixture['service'];
  let userModel: Fixture['userModel'];
  let profileModel: Fixture['profileModel'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let auditLogsModel: Fixture['auditLogsModel'];
  beforeEach(async () => {
    ({
      deps,
      service,
      userModel,
      profileModel,
      fineractService,
      loanModel,
      auditLogsModel,
    } = await createLoanFixture());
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
      // LoanService and CreditScoreService query the same loan collection.
      Object.assign(loanModel, mockLoanModel);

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
      });

      expect(mockLoanModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ loanIntent: 'PERSONAL' }),
      );
    });

    it('2. borrower no longer eligible -> rejected', async () => {
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 200 }); // too low
      await expect(service.createDraft('user-1', draftInput)).rejects.toThrow(
        'Borrower is not eligible',
      );
    });

    it('blocks new loan drafts while the borrower has a defaulted loan', async () => {
      mockLoanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });

      await expect(service.createDraft('user-1', draftInput)).rejects.toThrow(
        'Borrower is not eligible',
      );
      expect(mockLoanModel.countDocuments).toHaveBeenCalledWith({
        borrowerId: 'user-1',
        repaymentStatus: 'DEFAULTED',
        status: { $in: ['ACTIVE', 'OVERDUE'] },
      });
    });

    it('3. product does not exist -> rejected', async () => {
      fineractService.listLoanProducts.mockResolvedValue([]);
      await expect(service.createDraft('user-1', draftInput)).rejects.toThrow(
        'Loan product not found or inactive',
      );
    });

    it('4. Fineract unavailable -> upstream/system error', async () => {
      fineractService.listLoanProducts.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await expect(service.createDraft('user-1', draftInput)).rejects.toThrow(
        ServiceUnavailableException,
      );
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
        service.createDraft('user-1', { ...draftInput, amount: 99999 }),
      ).rejects.toThrow(
        'Loan amount exceeds the current P2P Credit Score limit.',
      );
    });

    it('8. amount above max -> rejected', async () => {
      await expect(
        service.createDraft('user-1', {
          ...draftInput,
          amount: 50000001,
        }),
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
        }),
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
        service.createDraft('user-1', { ...draftInput, termMonths: 5 }),
      ).rejects.toThrow('Loan term is outside allowed limits');
    });

    it('11. term above allowed max -> reject', async () => {
      await expect(
        service.createDraft('user-1', { ...draftInput, termMonths: 25 }),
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
        }),
      ).rejects.toThrow(
        'Receiving account is invalid or not owned by borrower',
      );
    });

    it('16. missing minPrincipal -> LOAN_PRODUCT_CONFIGURATION_INVALID', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, minPrincipal: undefined },
      ]);
      await expect(service.createDraft('user-1', draftInput)).rejects.toThrow(
        AppException,
      );
    });

    it('17. missing maxPrincipal -> LOAN_PRODUCT_CONFIGURATION_INVALID', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, maxPrincipal: undefined },
      ]);
      await expect(service.createDraft('user-1', draftInput)).rejects.toThrow(
        AppException,
      );
    });

    it('18. malformed repaymentFrequencyType -> LOAN_PRODUCT_CONFIGURATION_INVALID', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          repaymentFrequencyType: { code: 'freq.weeks', value: 'Weeks' },
        },
      ]);
      await expect(service.createDraft('user-1', draftInput)).rejects.toThrow(
        AppException,
      );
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
      await service.createDraft('user-1', {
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
        service.createDraft('user-1', { ...draftInput, termMonths: 13 }),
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
        service.createDraft('user-1', { ...draftInput, termMonths: 6 }),
      ).rejects.toThrow('Loan term is outside allowed limits');
    });

    it('22. stale final preview is rejected before Mongo persistence', async () => {
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: 1001, externalId: 'user-1' });
      jest.spyOn(deps.preview, 'calculateRepaymentPreview').mockResolvedValue(
        Object.assign(new RepaymentPreviewResponse(), {
          previewFingerprint: 'CANONICAL_FINGERPRINT',
        }),
      );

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
      jest.spyOn(deps.preview, 'calculateRepaymentPreview').mockResolvedValue(
        Object.assign(new RepaymentPreviewResponse(), {
          previewFingerprint: 'CANONICAL_FINGERPRINT',
        }),
      );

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
      jest.spyOn(deps.preview, 'calculateRepaymentPreview').mockResolvedValue(
        Object.assign(new RepaymentPreviewResponse(), {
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
        }),
      );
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

    it('prepares a pending-confirmation application without submission side effects', async () => {
      prepareConfirmedPreview();
      const prepared = {
        _id: 'storage-prepared',
        id: 'loan-prepared',
        amount: toDecimal128(150000),
        currency: 'VND',
        loanProductId: 99,
        status: 'APPLICATION',
        applicationStep: 'CONFIRMATION',
        contractFlowVersion: 2,
        termMonths: 12,
      };
      mockLoanModel.create.mockResolvedValue(prepared);

      const result = await service.submitApplication('user-1', {
        ...draftInput,
        previewFingerprint: 'CANONICAL_FINGERPRINT',
      });

      expect(result).toBe(prepared);
      expect(mockLoanModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationSignatureStatus: 'PENDING',
          status: 'APPLICATION',
          applicationStep: 'CONFIRMATION',
          contractFlowVersion: 2,
          submittedAt: null,
          termsSnapshottedAt: null,
        }),
      );
      expect(auditLogsModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOAN_APPLICATION_PREPARED_FOR_CONFIRMATION',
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
        }),
      ).resolves.toBe(existing);
      expect(mockLoanModel.create).not.toHaveBeenCalled();
      expect(auditLogsModel.create).not.toHaveBeenCalled();
    });
  });
});
