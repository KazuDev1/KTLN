import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { SmartOtpCredential } from '@modules/auth/schemas/smart-otp-credential.schema';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { User } from '@modules/users/schemas/user.schema';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Loan } from '../loan/schemas/loan.schema';
import { INVESTMENT_READ_PROVIDERS } from './investment-read.providers';
import { InvestmentService } from './investment.service';
import { Investment } from './schemas/investment.schema';

describe('InvestmentService', () => {
  let service: InvestmentService;
  let investmentModel: any;
  let loanModel: any;
  let auditLogModel: any;
  let fineractService: any;
  let transactionsService: any;
  let bankingService: any;
  let financialMovementsService: any;
  let userModel: any;
  let smartOtpCredentialModel: any;

  beforeEach(async () => {
    investmentModel = {
      find: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };

    const investmentInstance = {
      save: jest.fn().mockResolvedValue(true),
      id: 'inv-1',
    };
    const investmentConstructor = jest
      .fn()
      .mockImplementation(() => investmentInstance) as any;
    Object.assign(investmentConstructor, investmentModel);
    const investmentFindOneExec = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockImplementation(async () => investmentInstance);
    investmentConstructor.findOne = jest.fn().mockReturnValue({
      exec: investmentFindOneExec,
      session: jest.fn().mockReturnThis(),
    });
    investmentModel = investmentConstructor;

    loanModel = {
      findById: jest.fn().mockReturnThis(),
      findOne: jest.fn().mockReturnThis(),
      findOneAndUpdate: jest.fn(),
      session: jest.fn().mockReturnThis(),
      exec: jest.fn(),
      find: jest.fn().mockReturnThis(),
    };

    auditLogModel = {
      create: jest.fn().mockResolvedValue(true),
    };

    fineractService = {
      findClient: jest.fn().mockResolvedValue({ id: 'fineract-client-1' }),
      verifySavingsAccountOwnership: jest.fn().mockResolvedValue(true),
      getSavingsAccount: jest.fn().mockResolvedValue({
        active: true,
        clientId: 'fineract-client-1',
        currencyCode: 'VND',
        id: 'default-savings',
        status: 'ACTIVE',
        availableBalance: 1_000_000_000,
      }),
      getSettlementSavingsAccountId: jest.fn().mockReturnValue('settlement-1'),
    };

    bankingService = {
      getDefaultBankAccount: jest.fn().mockResolvedValue({
        id: 'default-savings',
        status: 'ACTIVE',
      }),
    };
    financialMovementsService = {
      createPending: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      execute: jest.fn().mockResolvedValue({ completed: true }),
    };

    // User model mock – security guard needs ekycStatus + transactionPinHash
    userModel = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            id: 'investor-1',
            ekycStatus: 'APPROVED',
            transactionPinHash: '$2b$10$hash',
          }),
        }),
      }),
    };

    // SmartOtpCredential model mock – security guard checks status === 'ACTIVE'
    smartOtpCredentialModel = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue({ userId: 'investor-1', status: 'ACTIVE' }),
        }),
      }),
    };

    transactionsService = {
      runInTransaction: jest.fn().mockImplementation(async (cb) => {
        return cb({});
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvestmentService,
        ...INVESTMENT_READ_PROVIDERS,
        { provide: getModelToken(Investment.name), useValue: investmentModel },
        { provide: getModelToken(Loan.name), useValue: loanModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Payment.name), useValue: {} },
        { provide: getModelToken(AuditLog.name), useValue: auditLogModel },
        {
          provide: getModelToken(SmartOtpCredential.name),
          useValue: smartOtpCredentialModel,
        },
        { provide: TransactionManagerService, useValue: transactionsService },
        { provide: FineractService, useValue: fineractService },
        { provide: BankingService, useValue: bankingService },
        {
          provide: FinancialMovementService,
          useValue: financialMovementsService,
        },
      ],
    }).compile();

    service = module.get<InvestmentService>(InvestmentService);
  });

  describe('Phase 07 - Funding & Matching', () => {
    const loanId = 'loan-1';
    const investorId = 'investor-1';
    const borrowerId = 'borrower-1';

    it.each([
      { authorizationMethod: 'AUTO_INVEST_MANDATE', signatureMethod: null },
      {
        authorizationMethod: 'SMART_OTP',
        signatureMethod: 'AUTO_INVEST_MANDATE',
      },
    ] as const)(
      'records legacy auto-invest as funding authorization: %j',
      async (method) => {
        const recordWorkflowEvent = jest.fn().mockResolvedValue({});
        Object.assign(service, { blockchain: { recordWorkflowEvent } });
        loanModel.select = jest.fn().mockReturnThis();
        loanModel.lean = jest.fn().mockReturnThis();
        loanModel.exec.mockResolvedValue({
          id: loanId,
          borrowerId,
          amount: toDecimal128(1_000_000),
          contractFlowVersion: 1,
        });
        const position = Object.assign(new Investment(), method, {
          id: 'inv-1',
          loanId,
          status: 'CONFIRMED' as const,
          amount: toDecimal128(100_000),
          mandateId: 'private-mandate',
          loanOfferHash: 'a'.repeat(64),
        });
        await service['recordInvestmentBlockchainEvidence'](
          position,
          investorId,
        );
        expect(recordWorkflowEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            eventType: 'INVESTMENT_COMMITTED',
            details: {
              investmentId: 'inv-1',
              loanId,
              amount: '100000',
              currency: 'VND',
              ownershipBps: '1000',
              authorizationMethod: 'AUTO_INVEST_MANDATE',
              contractHash: position.loanOfferHash,
            },
          }),
        );
      },
    );

    describe('custody then final agreement (v2)', () => {
      beforeEach(() => {
        loanModel.exec.mockResolvedValue({
          id: loanId,
          borrowerId,
          status: 'FUNDING',
          contractFlowVersion: 2,
          amount: toDecimal128(1_000_000),
          fundedAmount: toDecimal128(0),
          reservedFundingAmount: toDecimal128(0),
          fundingExpiresAt: new Date(Date.now() + 60_000),
          receivingAccountId: 'borrower-account',
        });
      });

      it.each([
        ['manual', { acceptTerms: true }, 'otp-reference', 'SMART_OTP'],
        [
          'automated',
          {
            origin: 'AUTO_INVEST',
            authorizationMethod: 'AUTO_INVEST_MANDATE',
            autoInvestConfigId: 'rule-1',
            autoInvestExecutionId: 'execution-1',
            mandateId: 'mandate-1',
          },
          undefined,
          'AUTO_INVEST_MANDATE',
        ],
      ] as const)(
        'reserves %s funding in custody and publishes a pending agreement only',
        async (_, authorization, otp, method) => {
          const createForLoan = jest
            .fn()
            .mockResolvedValue({ status: 'PENDING' });
          const orchestrateFundedLoan = jest.fn();
          const recordWorkflowEvent = jest.fn().mockResolvedValue({});
          const offers = { findOne: jest.fn() };
          const investorAcceptances = { findOneAndUpdate: jest.fn() };
          Object.assign(service, {
            contracts: offers,
            investorAcceptances,
            contractService: { createForLoan },
            loanService: { orchestrateFundedLoan },
            blockchain: { recordWorkflowEvent },
          });
          const position: any = { save: jest.fn() };
          investmentModel.mockImplementation((values: any) =>
            Object.assign(position, values),
          );
          investmentModel.findOne.mockImplementation(() => ({
            session: jest.fn().mockReturnThis(),
            exec: jest.fn(async () => (position.id ? position : null)),
          }));
          const loan = await loanModel.exec();
          loanModel.select = jest.fn().mockReturnThis();
          loanModel.lean = jest.fn().mockReturnThis();
          loanModel.updateOne = jest.fn().mockReturnThis();
          loanModel.findOneAndUpdate
            .mockImplementationOnce((_filter: any, update: any) =>
              Object.assign(loan, update.$set),
            )
            .mockImplementationOnce((_filter: any, update: any) =>
              Object.assign(loan, update.$set),
            )
            .mockImplementationOnce(() => loanModel);
          await service.create(
            investorId,
            loanId,
            {
              ...authorization,
              amount: 1_000_000,
              idempotencyKey: 'key',
            },
            otp,
          );
          expect(position).toMatchObject({
            fundingAuthorizedAt: expect.any(Date),
            authorizationMethod: method,
            fundingVerificationReference: otp ?? 'mandate-1',
            fundingPath: 'CUSTODY',
            fundingState: 'CONFIRMED',
            contractStatus: 'PENDING',
            signatureMethod: null,
            signedAt: null,
          });
          expect(offers.findOne).not.toHaveBeenCalled();
          expect(investorAcceptances.findOneAndUpdate).not.toHaveBeenCalled();
          expect(financialMovementsService.createPending).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'INVESTMENT_FUNDING',
              toSavingsAccountId: 'settlement-1',
              toUserId: null,
            }),
            expect.any(Object),
          );
          expect(financialMovementsService.execute).toHaveBeenCalledWith('key');
          expect(loan.status).toBe('FUNDED');
          expect(loan.fundedAt).toBeInstanceOf(Date);
          expect(createForLoan).toHaveBeenCalledWith(borrowerId, loanId);
          expect(orchestrateFundedLoan).not.toHaveBeenCalled();
          const event = recordWorkflowEvent.mock.calls[0][0];
          expect(event).toMatchObject({
            subjectId: borrowerId,
            eventType: 'INVESTMENT_COMMITTED',
            details: { authorizationMethod: method },
          });
          expect(event.details).not.toHaveProperty('signatureMethod');
          expect(event.details).not.toHaveProperty('mandateId');
        },
      );

      it.each([
        [{ acceptTerms: false }, 'otp-reference'],
        [{ acceptTerms: true }, undefined],
        [
          {
            acceptTerms: true,
            signatureMethod: 'SMART_CA',
            smartCaTransactionId: 'old',
          },
          undefined,
        ],
        [{ authorizationMethod: 'AUTO_INVEST_MANDATE' }, undefined],
      ] as const)(
        'refuses missing consent, OTP or invalid legacy authorizations %#',
        async (input, otp) => {
          await expect(
            service.create(
              investorId,
              loanId,
              { ...input, amount: 100_000 },
              otp,
            ),
          ).rejects.toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
          expect(
            financialMovementsService.createPending,
          ).not.toHaveBeenCalled();
        },
      );
    });

    it('4. BORROWER cannot invest (blocked if investorId == borrowerId)', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        borrowerId: investorId, // Same ID
        status: 'FUNDING',
      });

      await expect(
        service.create(investorId, loanId, {
          amount: 100000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow(AppException);
    });

    it('2. non-APPROVED cannot enter FUNDING (or must be FUNDING to invest)', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        borrowerId: borrowerId,
        status: 'APPLICATION', // Not FUNDING
      });

      await expect(
        service.create(investorId, loanId, {
          amount: 100000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow(AppException);
    });

    it('15. Investor account ownership checked', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        borrowerId: borrowerId,
        status: 'FUNDING',
        fundingExpiresAt: new Date(Date.now() + 86_400_000),
        amount: toDecimal128(1000000),
        fundedAmount: toDecimal128(0),
      });

      fineractService.verifySavingsAccountOwnership.mockResolvedValueOnce(
        false,
      );

      await expect(
        service.create(investorId, loanId, {
          amount: 100000,
          smartOtp: '123456',
          transactionPin: '123456',
          sourceSavingsAccountId: 'invalid-acc',
        }),
      ).rejects.toThrow(AppException);
    });

    it('rejects an investment at an expired funding deadline before reserving or moving money', async () => {
      loanModel.exec.mockResolvedValueOnce({
        id: loanId,
        borrowerId,
        status: 'FUNDING',
        fundingExpiresAt: new Date(Date.now() - 1),
        amount: toDecimal128(1_000_000),
        fundedAmount: toDecimal128(0),
      });
      await expect(
        service.create(investorId, loanId, {
          amount: 100_000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow(
        'Loan funding deadline has passed or is not configured',
      );
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(financialMovementsService.createPending).not.toHaveBeenCalled();
      expect(transactionsService.runInTransaction).not.toHaveBeenCalled();
    });

    it('rejects auto investment when the selected savings account has insufficient balance', async () => {
      loanModel.exec.mockResolvedValueOnce({
        id: loanId,
        borrowerId,
        status: 'FUNDING',
        fundingExpiresAt: new Date(Date.now() + 86_400_000),
        amount: toDecimal128(1_000_000),
        fundedAmount: toDecimal128(0),
      });
      fineractService.getSavingsAccount.mockResolvedValueOnce({
        active: true,
        clientId: 'fineract-client-1',
        currencyCode: 'VND',
        id: 'default-savings',
        status: 'ACTIVE',
        availableBalance: 99_999,
      });

      await expect(
        service.create(investorId, loanId, {
          amount: 100_000,
          authorizationMethod: 'AUTO_INVEST_MANDATE',
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toMatchObject({ code: ErrorCode.INSUFFICIENT_FUNDS });

      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(financialMovementsService.createPending).not.toHaveBeenCalled();
    });

    it('does not create a final agreement or start disbursement for a cancelled loan', async () => {
      const createFinalAgreement = jest.fn();
      const orchestrateFundedLoan = jest.fn();
      (service as any).contractService = {
        createForLoan: createFinalAgreement,
      };
      (service as any).loanService = { orchestrateFundedLoan };
      await (service as any).orchestrateIfFullyFunded({
        investment: { id: 'investment-1' },
        loanId,
        loanStatus: 'STOPPED',
      });
      expect(createFinalAgreement).not.toHaveBeenCalled();
      expect(orchestrateFundedLoan).not.toHaveBeenCalled();
      expect(financialMovementsService.createPending).not.toHaveBeenCalled();
    });

    it('uses the public Loan.id throughout investment lookup and update', async () => {
      const publicLoanId = 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269';
      const mongoLoanId = new Types.ObjectId();
      loanModel.exec
        .mockResolvedValueOnce({
          _id: mongoLoanId,
          id: publicLoanId,
          borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(0),
        })
        .mockResolvedValueOnce({
          _id: mongoLoanId,
          id: publicLoanId,
          borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(0),
        })
        .mockResolvedValueOnce({
          _id: mongoLoanId,
          id: publicLoanId,
          borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(0),
          reservedFundingAmount: toDecimal128(100000),
        });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: mongoLoanId,
        id: publicLoanId,
        fundedAmount: toDecimal128(100000),
        reservedFundingAmount: toDecimal128(100000),
        status: 'FUNDING',
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: mongoLoanId,
        id: publicLoanId,
        fundedAmount: toDecimal128(100000),
        reservedFundingAmount: toDecimal128(0),
        status: 'FUNDING',
      });

      await service.create(investorId, publicLoanId, {
        amount: 100000,
        smartOtp: '123456',
        transactionPin: '123456',
      });

      expect(loanModel.findById).not.toHaveBeenCalled();
      expect(loanModel.findOne).toHaveBeenNthCalledWith(1, {
        id: publicLoanId,
      });
      expect(loanModel.findOne).toHaveBeenNthCalledWith(2, {
        id: publicLoanId,
      });
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          id: publicLoanId,
          status: 'FUNDING',
          fundingExpiresAt: { $gt: expect.any(Date) },
        }),
        expect.objectContaining({
          $set: expect.objectContaining({
            reservedFundingAmount: expect.any(Object),
          }),
        }),
        expect.any(Object),
      );
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ id: publicLoanId, status: 'FUNDING' }),
        expect.objectContaining({
          $set: expect.objectContaining({ fundedAmount: toDecimal128(100000) }),
        }),
        expect.any(Object),
      );
    });

    it('rejects a concurrent investor when another request wins the atomic funding reservation', async () => {
      loanModel.exec
        .mockResolvedValueOnce({
          id: loanId,
          borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1_000_000),
          fundedAmount: toDecimal128(900_000),
          reservedFundingAmount: toDecimal128(0),
        })
        .mockResolvedValueOnce({
          id: loanId,
          borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1_000_000),
          fundedAmount: toDecimal128(900_000),
          reservedFundingAmount: toDecimal128(0),
        });
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await expect(
        service.create(investorId, loanId, {
          amount: 100_000,
          authorizationMethod: 'AUTO_INVEST_MANDATE',
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow('Loan funding changed; retry the investment');

      expect(loanModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          id: loanId,
          fundedAmount: toDecimal128(900_000),
          status: 'FUNDING',
          fundingExpiresAt: { $gt: expect.any(Date) },
        }),
        expect.objectContaining({
          $set: expect.objectContaining({
            reservedFundingAmount: expect.any(Object),
          }),
        }),
        expect.any(Object),
      );
      expect(financialMovementsService.createPending).not.toHaveBeenCalled();
    });

    it('8. partial funding succeeds and 9. fundedAmount increments correctly', async () => {
      loanModel.exec
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(0),
        })
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(0),
        })
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(0),
          reservedFundingAmount: toDecimal128(200000),
        });

      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: loanId,
        id: loanId,
        fundedAmount: toDecimal128(0),
        reservedFundingAmount: toDecimal128(200000),
        status: 'FUNDING',
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: loanId,
        id: loanId,
        fundedAmount: toDecimal128(200000),
        reservedFundingAmount: toDecimal128(0),
        status: 'FUNDING',
      });

      const res = await service.create(investorId, loanId, {
        amount: 200000,
        smartOtp: '123456',
        transactionPin: '123456',
      });

      expect(res).toBeDefined();
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        expect.any(Object),
        {
          $set: {
            fundedAmount: toDecimal128(200000),
            reservedFundingAmount: toDecimal128(0),
            status: 'FUNDING',
          },
        },
        expect.any(Object),
      );
    });

    it('13. exact final funding -> FUNDED', async () => {
      loanModel.exec
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(800000),
        })
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(800000),
        })
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(800000),
          reservedFundingAmount: toDecimal128(200000),
        });

      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: loanId,
        id: loanId,
        fundedAmount: toDecimal128(800000),
        reservedFundingAmount: toDecimal128(200000),
        status: 'FUNDING',
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: loanId,
        id: loanId,
        fundedAmount: toDecimal128(1000000),
        reservedFundingAmount: toDecimal128(0),
        status: 'FUNDED',
      });

      const res = await service.create(investorId, loanId, {
        amount: 200000,
        smartOtp: '123456',
        transactionPin: '123456',
      });

      expect(res).toBeDefined();
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        expect.any(Object),
        {
          $set: {
            fundedAmount: toDecimal128(1000000),
            reservedFundingAmount: toDecimal128(0),
            status: 'FUNDED',
          },
        },
        expect.any(Object),
      );
    });

    it('commits a pre-deadline reserved final investment after expiry as one FUNDED transition', async () => {
      const reservedInvestment = {
        id: 'investment-final',
        loanId,
        fundingIdempotencyKey: 'funding-final-key',
        amount: toDecimal128(200_000),
        status: 'CONFIRMED',
        fundingState: 'PENDING',
        save: jest.fn().mockResolvedValue(true),
      };
      investmentModel.findOne.mockReturnValueOnce({
        session: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(reservedInvestment),
      });
      const expiredLoanWithReservation = {
        id: loanId,
        borrowerId,
        status: 'FUNDING',
        fundingExpiresAt: new Date(Date.now() - 1),
        amount: toDecimal128(1_000_000),
        fundedAmount: toDecimal128(800_000),
        reservedFundingAmount: toDecimal128(200_000),
      };
      loanModel.exec.mockResolvedValueOnce(expiredLoanWithReservation);
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        ...expiredLoanWithReservation,
        fundedAmount: toDecimal128(1_000_000),
        reservedFundingAmount: toDecimal128(0),
        status: 'FUNDED',
      });

      const result = await (service as any).finalizeFunding(
        investorId,
        'funding-final-key',
        200_000,
      );

      expect(result.loanStatus).toBe('FUNDED');
      expect(reservedInvestment.status).toBe('CONFIRMED');
      expect(reservedInvestment.fundingState).toBe('CONFIRMED');
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ id: loanId, status: 'FUNDING' }),
        {
          $set: expect.objectContaining({
            status: 'FUNDED',
            reservedFundingAmount: toDecimal128(0),
          }),
        },
        expect.any(Object),
      );
      expect(auditLogModel.create).toHaveBeenCalled();
    });

    it('7. amount > remaining rejected', async () => {
      loanModel.exec
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(900000),
        })
        .mockResolvedValueOnce({
          _id: loanId,
          id: loanId,
          borrowerId: borrowerId,
          status: 'FUNDING',
          fundingExpiresAt: new Date(Date.now() + 86_400_000),
          amount: toDecimal128(1000000),
          fundedAmount: toDecimal128(900000),
        });

      await expect(
        service.create(investorId, loanId, {
          amount: 200000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow('Investment exceeds the remaining loan amount');
    });

    it('14. further investment after FUNDED rejected', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        id: loanId,
        borrowerId: borrowerId,
        status: 'FUNDED',
        amount: toDecimal128(1000000),
        fundedAmount: toDecimal128(1000000),
      });

      await expect(
        service.create(investorId, loanId, {
          amount: 100000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow('Loan is not open for funding (must be FUNDING)');
    });
  });

  describe('Security prerequisites guard', () => {
    const loanId = 'loan-1';
    const investorId = 'investor-1';

    it('rejects when Transaction PIN is not configured', async () => {
      userModel.findOne.mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            id: investorId,
            ekycStatus: 'APPROVED',
            transactionPinHash: null,
          }),
        }),
      });

      await expect(
        service.create(investorId, loanId, {
          amount: 100000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow(AppException);
    });

    it('rejects when Smart OTP is not active', async () => {
      smartOtpCredentialModel.findOne.mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue({ userId: investorId, status: 'PENDING' }),
        }),
      });

      await expect(
        service.create(investorId, loanId, {
          amount: 100000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow(AppException);
    });

    it('rejects when eKYC is not approved', async () => {
      userModel.findOne.mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            id: investorId,
            ekycStatus: 'PENDING',
            transactionPinHash: '$2b$10$hash',
          }),
        }),
      });

      await expect(
        service.create(investorId, loanId, {
          amount: 100000,
          smartOtp: '123456',
          transactionPin: '123456',
        }),
      ).rejects.toThrow(AppException);
    });
  });
});
