import { InjectModel } from '@nestjs/mongoose';
import { Injectable, Logger } from '@nestjs/common';
import { LoanDisbursementService } from './loan-disbursement.service';
import { LoanProvisioningService } from './loan-provisioning.service';
import { LoanDisbursementGuardsService } from './loan-disbursement-guards.service';
import { Model } from 'mongoose';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { Loan } from './schemas/loan.schema';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { AUTOMATIC_DISBURSEMENT_POLICY_VERSION } from './loan-disbursement.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
@Injectable()
export class LoanDisbursementPolicyService {
  private readonly logger = new Logger(LoanDisbursementPolicyService.name);
  constructor(
    private readonly execution: LoanDisbursementService,
    private readonly provisioning: LoanProvisioningService,
    private readonly guards: LoanDisbursementGuardsService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  /** Starts automatic disbursement once every funded-loan guard passes. */
  async evaluateDisbursementPolicy(loanId: string, actorUserId = 'SYSTEM') {
    let loan = await this.provisioning.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.status === 'ACTIVE' && loan.disbursementStatus === 'COMPLETED')
      return loan;
    if (loan.status !== 'FUNDED')
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    const agreement = await this.guards.findFinalFundedAgreement(
      String(loan.id),
    );
    const guards = await this.guards.disbursementGuards(loan, agreement);
    if (!guards.ready) return loan;
    // Resume an interrupted automatic approval. Failed and reconcilable
    // payouts still require the explicit retry flow and all its guards.
    if (
      loan.contractFlowVersion === 2 &&
      loan.disbursementApprovalStatus === 'AUTO_APPROVED' &&
      (loan.disbursementStatus === 'PENDING' ||
        (loan.disbursementStatus === 'PROCESSING' &&
          loan.disbursementLastAttemptAt &&
          loan.disbursementLastAttemptAt.getTime() < Date.now() - 60000))
    ) {
      return this.execution.executeDisbursement(loanId, actorUserId);
    }
    if (loan.disbursementStatus === 'PROCESSING') {
      return loan;
    }
    const now = new Date();
    const update = await this.loans
      .findOneAndUpdate(
        {
          id: loan.id,
          status: 'FUNDED',
          ...(loan.contractFlowVersion === 2 && {
            signingStatus: 'SIGNED',
            refundBatchId: null,
            refundStartedAt: null,
          }),
          $or: [
            { disbursementDecisionMode: null },
            { disbursementDecisionMode: { $exists: false } },
            {
              disbursementApprovalStatus: {
                $in: ['PENDING', 'MANUALLY_APPROVED'],
              },
            },
            { disbursementStatus: null },
          ],
        },
        {
          $set: {
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
            disbursementStatus: 'PENDING',
            ...(loan.contractFlowVersion === 2 && {
              fundedOrchestrationStatus: 'PROCESSING',
              fundedOrchestrationStep: 'DISBURSING',
            }),
            disbursementThresholdSnapshot: null,
            disbursementPolicyVersion: AUTOMATIC_DISBURSEMENT_POLICY_VERSION,
            disbursementDecisionEvaluatedAt: now,
            disbursementAutoApprovedAt: now,
            disbursementApprovedBy: 'SYSTEM',
            disbursementApprovedAt: now,
            disbursementFailureCode: null,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!update) {
      return (await this.provisioning.findLoanForCoreOperation(loanId)) ?? loan;
    }
    loan = update;
    await this.auditLogs.create({
      action: 'DISBURSEMENT_AUTOMATIC_STARTED',
      actorUserId,
      result: 'SUCCESS',
      targetId: String(loan.id),
      targetType: 'LOAN',
      metadata: {
        amount: decimalToSafeNumber(loan.amount),
        policyVersion: AUTOMATIC_DISBURSEMENT_POLICY_VERSION,
      },
    });
    return this.execution.executeDisbursement(String(loan.id), 'SYSTEM');
  }

  approveDisbursement(loanId: string, staffUserId: string): Promise<never> {
    void loanId;
    void staffUserId;
    return Promise.reject(
      new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message:
          'Manual disbursement approval has been retired; use automatic orchestration or retry.',
      }),
    );
  }

  async retryDisbursement(loanId: string, staffUserId: string) {
    const loan = await this.provisioning.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.status === 'ACTIVE' && loan.disbursementStatus === 'COMPLETED')
      return loan;
    if (
      !['FAILED', 'RECONCILIATION_REQUIRED'].includes(
        loan.disbursementStatus ?? '',
      )
    ) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Only a failed or reconcilable disbursement can be retried',
      });
    }
    await this.auditLogs.create({
      action: 'DISBURSEMENT_RETRY_REQUESTED',
      actorUserId: staffUserId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
    });
    return this.execution.executeDisbursement(loanId, staffUserId, true);
  }

  async orchestrateFundedLoan(loanId: string, actorUserId = 'SYSTEM') {
    const loan = await this.provisioning.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.status === 'ACTIVE' && loan.fineractPayoutStatus === 'COMPLETED') {
      return loan;
    }
    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }

    const contract = await this.guards.findFinalFundedAgreement(
      String(loan.id),
    );
    if (!contract || contract.status !== 'ACTIVE') {
      return loan;
    }

    // Persist the funding-complete milestone once the final agreement exists;
    // retries keep the original timestamp instead of resetting the journey.
    if (!loan.fundedAt) {
      loan.fundedAt = new Date();
      await loan.save();
    }

    // The last signature triggers V2 orchestration. Legacy loans continue
    // to start automatically when the funding target is reached.
    return this.evaluateDisbursementPolicy(String(loan.id), actorUserId);
  }

  /**
   * One-shot compatibility pass for FUNDED records created before the
   * disbursement decision fields existed. It never fabricates a final
   * agreement; records that fail a guard remain untouched for staff review.
   */
  async reconcileLegacyDisbursementDecisions() {
    const candidates = await this.loans
      .find({
        status: 'FUNDED',
        $or: [
          { disbursementDecisionMode: null },
          { disbursementDecisionMode: { $exists: false } },
          {
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
            disbursementStatus: {
              $in: ['FAILED', 'RECONCILIATION_REQUIRED'],
            },
          },
        ],
      })
      .select('id')
      .lean()
      .exec();
    let evaluated = 0;
    let skipped = 0;
    let failed = 0;
    for (const candidate of candidates) {
      try {
        const result = await this.evaluateDisbursementPolicy(
          String(candidate.id),
          'SYSTEM:MIGRATION',
        );
        if (result.disbursementDecisionMode) evaluated += 1;
        else skipped += 1;
      } catch {
        failed += 1;
        this.logger.warn(
          'Legacy disbursement reconciliation failed for [redacted]',
        );
      }
    }
    return { candidates: candidates.length, evaluated, skipped, failed };
  }
}
