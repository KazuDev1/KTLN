import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ContractService } from './contract.service';
import { Contract } from './schemas/contract.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { AuthService } from '@modules/auth/auth.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AppException } from '@common/exceptions/app.exception';

describe('ContractService', () => {
  let service: ContractService;
  let contractModel: any;
  let loanModel: any;
  let ekycProfileModel: any;
  let auditLogModel: any;
  let transactionsService: any;
  let authService: any;

  beforeEach(async () => {
    contractModel = {
      findOne: jest.fn().mockReturnThis(),
      find: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      session: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    };

    const contractInstance = {
      save: jest.fn().mockResolvedValue(true),
      id: 'contract-1',
      status: 'PENDING',
    };
    const contractConstructor = jest
      .fn()
      .mockImplementation(() => contractInstance) as any;
    Object.assign(contractConstructor, contractModel);
    contractModel = contractConstructor;

    loanModel = {
      findOne: jest.fn().mockReturnThis(),
      session: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };

    ekycProfileModel = {
      findOne: jest.fn().mockReturnThis(),
      session: jest.fn().mockReturnThis(),
      exec: jest.fn(),
    };

    auditLogModel = {
      create: jest.fn().mockResolvedValue(true),
    };

    authService = {
      verifySmartOtp: jest.fn().mockResolvedValue({ valid: true }),
    };

    transactionsService = {
      runInTransaction: jest.fn().mockImplementation(async (cb) => {
        return cb({});
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractService,
        { provide: getModelToken(Contract.name), useValue: contractModel },
        { provide: getModelToken(Loan.name), useValue: loanModel },
        {
          provide: getModelToken(EkycProfile.name),
          useValue: ekycProfileModel,
        },
        { provide: getModelToken(AuditLog.name), useValue: auditLogModel },
        { provide: TransactionManagerService, useValue: transactionsService },
        { provide: AuthService, useValue: authService },
      ],
    }).compile();

    service = module.get<ContractService>(ContractService);
  });

  describe('Phase 09 - Contract', () => {
    const loanId = 'loan-1';
    const userId = 'borrower-1';

    it('1. FUNDED Loan creates Contract', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        id: loanId,
        borrowerId: userId,
        status: 'FUNDED',
        amount: toDecimal128(1000000),
        fundedAmount: toDecimal128(1000000),
        termMonths: 12,
        annualInterestRate: toDecimal128(10),
      });

      ekycProfileModel.exec.mockResolvedValueOnce({
        fullName: 'Borrower 1',
      });

      contractModel.exec.mockResolvedValueOnce(null);

      const res = await service.createForLoan(userId, loanId);
      expect(res).toBeDefined();
    });

    it('looks up a funded loan by public Loan.id, not Mongo _id', async () => {
      const publicLoanId = 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269';
      loanModel.exec.mockResolvedValueOnce({
        _id: '507f1f77bcf86cd799439011',
        id: publicLoanId,
        borrowerId: userId,
        status: 'FUNDED',
        amount: toDecimal128(1000000),
        fundedAmount: toDecimal128(1000000),
        termMonths: 12,
        annualInterestRate: toDecimal128(10),
      });
      ekycProfileModel.exec.mockResolvedValueOnce({ fullName: 'Borrower 1' });
      contractModel.exec.mockResolvedValueOnce(null);

      await service.createForLoan(userId, publicLoanId);

      expect(loanModel.findOne).toHaveBeenCalledWith({ id: publicLoanId });
    });

    it('2. non-FUNDED Loan rejected', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        borrowerId: userId,
        status: 'APPROVED',
      });

      await expect(service.createForLoan(userId, loanId)).rejects.toThrow(
        AppException,
      );
    });

    it('12. fundedAmount integrity checked', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        borrowerId: userId,
        status: 'FUNDED',
        amount: toDecimal128(1000000),
        fundedAmount: toDecimal128(900000),
      });

      await expect(service.createForLoan(userId, loanId)).rejects.toThrow(
        'Loan funding integrity error',
      );
    });

    it('3. duplicate creation idempotent', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        id: loanId,
        borrowerId: userId,
        status: 'FUNDED',
        amount: toDecimal128(1000000),
        fundedAmount: toDecimal128(1000000),
      });

      contractModel.exec.mockResolvedValueOnce({
        id: 'existing-contract',
      });

      const res = await service.createForLoan(userId, loanId);
      expect(res.id).toBe('existing-contract');
    });

    it('16. borrower cannot access others Contract', async () => {
      loanModel.exec.mockResolvedValueOnce({
        _id: loanId,
        borrowerId: 'other-user',
        status: 'FUNDED',
      });

      await expect(service.createForLoan(userId, loanId)).rejects.toThrow(
        'Not authorized',
      );
    });

    it('4. concurrent generation creates one Contract', async () => {
      // Mock two loans returning correctly
      loanModel.exec.mockResolvedValue({
        _id: loanId,
        id: loanId,
        borrowerId: userId,
        status: 'FUNDED',
        amount: toDecimal128(1000000),
        fundedAmount: toDecimal128(1000000),
        annualInterestRate: toDecimal128(10),
      });

      ekycProfileModel.exec.mockResolvedValue({
        fullName: 'Borrower 1',
      });

      // First findOne returns null (no existing contract)
      // For E11000 retry, it returns the existing contract
      contractModel.exec
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'concurrent-contract' }); // The retry fetch

      let saveCount = 0;
      // We need to modify the instance that the constructor returns
      contractModel.mockImplementation(() => {
        return {
          id: 'concurrent-contract',
          save: jest.fn().mockImplementation(function (this: any) {
            saveCount++;
            if (saveCount > 1) {
              const err = new Error('Duplicate key');
              (err as any).code = 11000;
              return Promise.reject(err);
            }
            return Promise.resolve(this);
          }),
        };
      });

      const [res1, res2] = await Promise.all([
        service.createForLoan(userId, loanId),
        service.createForLoan(userId, loanId),
      ]);

      expect(saveCount).toBe(2);
      expect(res1.id).toBe('concurrent-contract');
      expect(res2.id).toBe('concurrent-contract');
    });
  });
});
