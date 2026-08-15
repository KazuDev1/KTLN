import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Contract } from './schemas/contract.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { AuthService } from '@modules/auth/auth.service';
import { createHash } from 'crypto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class ContractService {
  constructor(
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly transactions: TransactionManagerService,
    private readonly authService: AuthService,
  ) {}

  listForUser(userId: string) {
    return this.contracts.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  async getByLoan(userId: string, loanId: string) {
    const contract = await this.contracts.findOne({ userId, loanId }).exec();
    if (!contract) {
      throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    }
    return contract;
  }

  async createForLoan(userId: string, loanId: string) {
    return this.transactions.runInTransaction(async (session) => {
      // 1. Fetch the Loan
      const loan = await this.loans
        // Contract routes use the public Loan.id, not Mongo's internal _id.
        .findOne({ id: loanId })
        .session(session)
        .exec();
      if (!loan) {
        throw new AppException(ErrorCode.LOAN_NOT_FOUND);
      }

      // 2. Authorization
      if (loan.borrowerId !== userId) {
        throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
          message: 'Not authorized',
        });
      }

      // 3. Status invariant: MUST be FUNDED
      if (loan.status !== 'FUNDED') {
        throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
      }

      // 4. Integrity invariant: fundedAmount == amount
      if (loan.fundedAmount.toString() !== loan.amount.toString()) {
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED, {
          message: 'Loan funding integrity error',
        });
      }

      // 5. Check if contract already exists (idempotency/unique per loan)
      const existingContract = await this.contracts
        .findOne({ loanId: loan.id })
        .session(session)
        .exec();
      if (existingContract) {
        return existingContract; // Idempotent
      }

      // 6. Identity Snapshot
      const ekycProfile = await this.ekycProfiles
        .findOne({ userId, status: 'APPROVED' })
        .session(session)
        .exec();

      if (!ekycProfile) {
        throw new AppException(ErrorCode.EKYC_NOT_APPROVED);
      }

      const identitySnapshot = {
        fullName: ekycProfile.fullName,
        dateOfBirth: ekycProfile.dateOfBirth,
        citizenIdMasked: ekycProfile.citizenIdMasked,
        permanentAddress: ekycProfile.permanentAddress,
      };

      // 7. Terms Snapshot (Financial terms from Phase 05)
      const termsSnapshot = {
        amount: Number(loan.amount.toString()),
        termMonths: loan.termMonths,
        annualInterestRate: Number(loan.annualInterestRate.toString()),
        purpose: loan.purpose,
        expectedDisbursementDate: loan.expectedDisbursementDate,
        loanProductId: loan.loanProductId,
        platformFee: loan.acceptedPlatformFee
          ? Number(loan.acceptedPlatformFee.toString())
          : 0,
        platformFeeTiming: 'DISBURSEMENT',
      };

      // Calculate Deterministic Hash
      const payload = JSON.stringify({
        loanId: loan.id,
        userId,
        termsSnapshot,
        identitySnapshot,
      });
      const documentHash = createHash('sha256').update(payload).digest('hex');

      // 8. Create Contract
      const contract = new this.contracts({
        userId,
        loanId: loan.id,
        type: 'LOAN',
        status: 'PENDING',
        documentHash,
        termsSnapshot,
        identitySnapshot,
      });

      try {
        await contract.save({ session });
      } catch (e: any) {
        if (e.code === 11000) {
          // Duplicate key error - another transaction created it concurrently
          const existing = await this.contracts
            .findOne({ loanId: loan.id })
            .session(session)
            .exec();
          if (existing) {
            return existing;
          }
        }
        throw e;
      }

      // 9. Audit Event
      await this.auditLogs.create(
        [
          {
            action: 'CONTRACT_CREATED',
            actorUserId: userId,
            result: 'SUCCESS',
            targetId: contract.id,
            targetType: 'CONTRACT',
            metadata: {
              loanId: loan.id,
              documentHash,
            },
          },
        ],
        { session },
      );

      return contract;
    });
  }

  async signContract(userId: string, loanId: string, smartOtp: string) {
    return this.transactions.runInTransaction(async (session) => {
      // 1. Verify Smart OTP
      await this.authService.verifySmartOtp(userId, { otp: smartOtp });

      // 2. Fetch Contract
      const contract = await this.contracts
        .findOne({ userId, loanId })
        .session(session)
        .exec();

      if (!contract) {
        throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
      }

      if (contract.status === 'ACTIVE') {
        return contract; // Idempotent success
      }
      if (contract.status !== 'PENDING') {
        throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
      }

      // 3. Mark as ACTIVE
      contract.status = 'ACTIVE'; // Using ACTIVE as final/signed for Phase 09
      contract.signedAt = new Date();
      await contract.save({ session });

      // 4. Update Loan state if needed
      // Actually, Phase 09 docs don't mandate a new Loan state, but if there is 'CONTRACTED', we update it.
      // Assuming 'FUNDED' -> 'ACTIVE' or something, wait: LOAN_STATUSES has ACTIVE.
      // User prompt says: "FUNDED -> CONTRACTED or just wait". "Do not jump to Fineract/disbursement state."
      // I will leave Loan status as FUNDED because Phase 10 will do provisioning.

      // 5. Audit Event
      await this.auditLogs.create(
        [
          {
            action: 'CONTRACT_SIGNED',
            actorUserId: userId,
            result: 'SUCCESS',
            targetId: contract.id,
            targetType: 'CONTRACT',
            metadata: {
              loanId: loanId,
              signedAt: contract.signedAt,
            },
          },
        ],
        { session },
      );

      return contract;
    });
  }
}
