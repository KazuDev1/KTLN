import { InjectModel } from '@nestjs/mongoose';
import { LoanWorkflowService } from './loan-workflow.service';
import { Injectable, Optional, Inject } from '@nestjs/common';
import { LoanProvisioningService } from './loan-provisioning.service';
import { LoanDisbursementGuardsService } from './loan-disbursement-guards.service';
import { claimDisbursement } from './disbursement-claim';
import { formatFineractDate } from './fineract-date';
import { captureOriginalTermSnapshot } from './loan-original-term';
import { Model } from 'mongoose';
import { toDecimal128 } from '@common/utils/decimal.util';
import { Loan } from './schemas/loan.schema';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { NotificationService } from '@modules/notification/notification.service';
import { AUTOMATIC_DISBURSEMENT_POLICY_VERSION } from './loan-disbursement.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { sha256Canonical } from '@modules/blockchain/blockchain.service';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import { OverdueServicingService } from './overdue-servicing.service';
import { PlatformFeeSettlementService } from './platform-fee-settlement.service';
type DisbursementLoan = Omit<
  NonNullable<Awaited<ReturnType<FineractService['getLoan']>>>,
  'status' | 'timeline'
> & {
  status?: { code?: string };
  timeline?: { actualDisbursementDate?: number[] };
};

@Injectable()
export class LoanDisbursementService {
  constructor(
    private readonly workflow: LoanWorkflowService,
    private readonly provisioning: LoanProvisioningService,
    private readonly guards: LoanDisbursementGuardsService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @Optional()
    @Inject(OverdueServicingService)
    private readonly overdueServicing: OverdueServicingService | undefined,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly fineract: FineractService,
    @Optional()
    @Inject(BorrowingCapacityService)
    private readonly borrowingCapacity: BorrowingCapacityService | undefined,
    private readonly notifications: NotificationService,
    @Optional()
    @Inject(BankingService)
    private readonly banking: BankingService | undefined,
    @Optional()
    @Inject(FinancialMovementService)
    private readonly financialMovements: FinancialMovementService | undefined,
    @Optional()
    @InjectModel(FinancialMovement.name)
    private readonly financialMovementModel:
      Model<FinancialMovement> | undefined,
    @Optional()
    @Inject(PlatformFeeSettlementService)
    private readonly platformFeeSettlement:
      PlatformFeeSettlementService | undefined,
  ) {}

  async executeDisbursement(
    loanId: string,
    actorUserId: string,
    isRetry = false,
  ) {
    const current = await this.provisioning.findLoanForCoreOperation(loanId);
    if (!current) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (
      current.status === 'ACTIVE' &&
      current.disbursementStatus === 'COMPLETED'
    )
      return current;
    if (
      current.contractFlowVersion === 2 &&
      current.signingStatus !== 'SIGNED'
    ) {
      throw new AppException(ErrorCode.LOAN_NOT_READY_FOR_DISBURSEMENT);
    }
    const staleThreshold = new Date(Date.now() - 60_000);
    const claimed = await this.loans
      .findOneAndUpdate(
        {
          id: loanId,
          status: 'FUNDED',
          ...(current.contractFlowVersion === 2 && {
            signingStatus: 'SIGNED',
            refundBatchId: null,
            refundStartedAt: null,
          }),
          $or: [
            { disbursementStatus: null },
            { disbursementStatus: 'PENDING' },
            { disbursementStatus: 'FAILED' },
            { disbursementStatus: 'RECONCILIATION_REQUIRED' },
            {
              disbursementStatus: 'PROCESSING',
              disbursementLastAttemptAt: { $lt: staleThreshold },
            },
          ],
        },
        {
          $set: {
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
            disbursementThresholdSnapshot: null,
            disbursementPolicyVersion: AUTOMATIC_DISBURSEMENT_POLICY_VERSION,
            disbursementApprovedBy: 'SYSTEM',
            disbursementApprovedAt: new Date(),
            disbursementAutoApprovedAt: new Date(),
            disbursementStatus: 'PROCESSING',
            disbursementStartedAt: current.disbursementStartedAt ?? new Date(),
            disbursementLastAttemptAt: new Date(),
            disbursementFailureCode: null,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) {
      const raced = await this.provisioning.findLoanForCoreOperation(loanId);
      if (
        raced?.status === 'ACTIVE' &&
        raced.disbursementStatus === 'COMPLETED'
      )
        return raced;
      if (raced?.disbursementStatus === 'PROCESSING') {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Disbursement is already being processed or is not retryable',
      });
    }

    try {
      await this.guards.assertDisbursementReady(claimed, isRetry);
      const provisioned = await this.provisioning.provisionFineractLoan(loanId);
      const result = await this.disburseFineractLoan(
        String(provisioned.id),
        actorUserId,
      );
      const completed = await this.loans
        .findOneAndUpdate(
          { id: loanId },
          {
            $set: {
              disbursementStatus: 'COMPLETED',
              ...(current.contractFlowVersion === 2 && {
                fundedOrchestrationStatus: 'COMPLETED',
                fundedOrchestrationStep: 'ACTIVE',
                fundedOrchestrationFailureCode: null,
              }),
              disbursedAt:
                result.disbursedAt ??
                result.actualDisbursementDate ??
                new Date(),
              disbursementFailureCode: null,
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      await this.auditLogs.create({
        action: 'DISBURSEMENT_COMPLETED',
        actorUserId,
        result: 'SUCCESS',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: { fineractLoanId: result.fineractLoanId },
      });
      return completed ?? result;
    } catch (error: unknown) {
      const failureCode =
        error instanceof AppException
          ? error.code
          : ErrorCode.INTERNAL_SERVER_ERROR;
      const latestState = await this.loans
        .findOne({ id: loanId })
        .select('fineractDisbursementStatus fineractPayoutStatus')
        .lean()
        .exec();
      const reconciliationRequired =
        failureCode === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION ||
        failureCode === ErrorCode.FINERACT_UNAVAILABLE ||
        latestState?.fineractDisbursementStatus === 'DISBURSED';
      await this.loans
        .findOneAndUpdate(
          { id: loanId },
          {
            $set: {
              disbursementStatus: reconciliationRequired
                ? 'RECONCILIATION_REQUIRED'
                : 'FAILED',
              disbursementFailureCode: failureCode,
              ...(current.contractFlowVersion === 2 && {
                fundedOrchestrationStatus: reconciliationRequired
                  ? 'RECONCILIATION_REQUIRED'
                  : 'FAILED',
                fundedOrchestrationStep: 'FAILED',
                fundedOrchestrationFailureCode: failureCode,
              }),
              disbursementLastAttemptAt: new Date(),
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      await this.auditLogs.create({
        action: 'DISBURSEMENT_FAILED',
        actorUserId,
        result: 'FAILURE',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: { failureCode },
      });
      throw error;
    }
  }

  async disburseFineractLoan(loanId: string, staffUserId: string) {
    const loan = await this.provisioning.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    if (loan.contractFlowVersion === 2) {
      await this.guards.assertDisbursementReady(loan);
    } else {
      await this.guards.assertNoDefaultedLoan(loan.borrowerId);
    }

    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }
    if (this.overdueServicing && !loan.overduePolicySnapshot) {
      const config = await this.overdueServicing.configurationForLoan(loan);
      await this.loans
        .updateOne(
          {
            id: loan.id,
            $or: [
              { overduePolicySnapshot: null },
              { overduePolicySnapshot: { $exists: false } },
            ],
          },
          {
            $set: {
              overduePolicySnapshot: config,
              penaltyRuleVersion: config.tierRuleVersion,
              legalPolicyVersion: config.legalPolicyVersion,
              creditPenaltyRuleVersion: config.tierRuleVersion,
              overdueAccrualEffectiveAt: new Date(),
            },
          },
        )
        .exec();
    }
    if (loan.fundedAmount.toString() !== loan.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    const contract = await this.contracts
      .findOne({
        loanId: String(loan.id),
        type: 'LOAN',
        ...(loan.contractFlowVersion === 2
          ? {
              scope: 'FUNDED',
              flowVersion: 2,
              signingStatus: 'SIGNED',
              status: 'ACTIVE',
            }
          : { $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }] }),
      })
      .exec();
    if (!contract || contract.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.CONTRACT_STATE_INVALID, {
        message: 'An ACTIVE contract is required before disbursement',
      });
    }

    if (
      !loan.fineractLoanId ||
      loan.fineractProvisioningStatus !== 'PROVISIONED'
    ) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED, {
        message: 'Loan must be successfully provisioned in Fineract core first',
      });
    }

    const coreAlreadyDisbursed =
      loan.fineractDisbursementStatus === 'DISBURSED';
    let activeLoan = loan;
    if (!coreAlreadyDisbursed) {
      const lockedLoan = await claimDisbursement(this.loans, loan.id);
      if (!lockedLoan) {
        const currentLoan = await this.loans.findOne({ id: loan.id }).exec();
        if (
          currentLoan &&
          currentLoan.fineractDisbursementStatus === 'DISBURSED'
        ) {
          activeLoan = currentLoan;
        } else if (
          currentLoan &&
          currentLoan.fineractDisbursementStatus === 'DISBURSING'
        ) {
          throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
            message: 'Loan is currently being disbursed by another process',
          });
        } else {
          throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
            message: 'Loan cannot be disbursed due to invalid state',
          });
        }
      } else {
        activeLoan = lockedLoan;
      }
    }

    if (activeLoan.receivingAccountId) {
      const client = await this.fineract.findClient(activeLoan.borrowerId);
      if (!client) {
        activeLoan.fineractDisbursementStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
      }

      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        activeLoan.receivingAccountId,
      );
      if (!ownsAccount) {
        activeLoan.fineractDisbursementStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_RECEIVING_ACCOUNT_INVALID);
      }
    }

    let coreLoan: DisbursementLoan | null = null;
    try {
      coreLoan = await this.fineract.getLoan(activeLoan.fineractLoanId!);
    } catch {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Cannot verify loan status in core banking',
      });
    }

    if (!coreLoan) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
        message: 'Core loan not found for mapped ID',
      });
    }

    const statusCode = coreLoan.status?.code;

    if (
      statusCode === 'loanStatusType.rejected' ||
      statusCode === 'loanStatusType.closed' ||
      statusCode === 'loanStatusType.cancelled'
    ) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.CORE_LOAN_STATE_INVALID);
    }

    // Confirm the core disbursement before paying the borrower. A retry reuses
    // the deterministic movement instead of repeating the provider command.
    if (
      statusCode === 'loanStatusType.active' &&
      coreLoan.summary?.principalOutstanding == null
    ) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Fineract servicing outstanding is unavailable',
      });
    }

    const nowStr = formatFineractDate(new Date());

    try {
      if (
        !coreAlreadyDisbursed &&
        statusCode === 'loanStatusType.submitted.and.pending.approval'
      ) {
        await this.fineract.approveLoan(activeLoan.fineractLoanId!, {
          approvedLoanAmount: Number(activeLoan.amount.toString()),
          approvedOnDate: nowStr,
          expectedDisbursementDate: activeLoan.expectedDisbursementDate
            ? formatFineractDate(activeLoan.expectedDisbursementDate)
            : nowStr,
        });

        await this.auditLogs.create([
          {
            action: 'FINERACT_LOAN_APPROVED',
            actorUserId: staffUserId || 'SYSTEM',
            result: 'SUCCESS',
            targetId: activeLoan.id,
            targetType: 'LOAN',
            metadata: { fineractLoanId: activeLoan.fineractLoanId },
          },
        ]);
      }

      if (
        !coreAlreadyDisbursed &&
        (statusCode === 'loanStatusType.submitted.and.pending.approval' ||
          statusCode === 'loanStatusType.approved')
      ) {
        const disbursementExternalId = `loan-disbursement:${activeLoan.id}`;
        const transactions = await this.fineract.listLoanTransactions(
          activeLoan.fineractLoanId!,
        );
        const alreadyRecorded = transactions.some(
          (transaction) => transaction.externalId === disbursementExternalId,
        );
        if (!alreadyRecorded) {
          await this.guards.assertNoDefaultedLoan(activeLoan.borrowerId);
          await this.fineract.disburseLoan(activeLoan.fineractLoanId!, {
            transactionAmount: Number(activeLoan.amount.toString()),
            actualDisbursementDate: nowStr,
            externalId: disbursementExternalId,
          });
        }

        await this.auditLogs.create([
          {
            action: 'LOAN_DISBURSEMENT_STARTED',
            actorUserId: staffUserId || 'SYSTEM',
            result: 'SUCCESS',
            targetId: activeLoan.id,
            targetType: 'LOAN',
            metadata: { fineractLoanId: activeLoan.fineractLoanId },
          },
        ]);
      }
    } catch (err: unknown) {
      // A provider timeout can happen after Fineract committed the command.
      // Re-read the core resource before marking the operation as a failure;
      // this prevents a duplicate command and lets the deterministic payout
      // movement be safely reconciled on the next retry.
      const reconciledCore: DisbursementLoan | null = await this.fineract
        .getLoan(activeLoan.fineractLoanId!)
        .catch(() => null);
      if (
        reconciledCore?.status?.code === 'loanStatusType.active' &&
        reconciledCore.summary?.principalOutstanding != null
      ) {
        coreLoan = reconciledCore;
      } else {
        activeLoan.fineractDisbursementStatus = 'RECONCILIATION_REQUIRED';
        await activeLoan.save();
        await this.auditLogs.create([
          {
            action: 'LOAN_DISBURSEMENT_FAILED',
            actorUserId: staffUserId || 'SYSTEM',
            result: 'FAILURE',
            targetId: activeLoan.id,
            targetType: 'LOAN',
            metadata: {
              errorCode:
                err instanceof AppException
                  ? err.code
                  : ErrorCode.FINANCIAL_TRANSFER_FAILED,
            },
          },
        ]);
        throw new AppException(
          err instanceof AppException &&
            err.code === ErrorCode.FINERACT_UNAVAILABLE
            ? ErrorCode.FINERACT_UNAVAILABLE
            : ErrorCode.INTERNAL_SERVER_ERROR,
          { message: 'Disbursement failed in Fineract core' },
        );
      }
    }

    let finalCoreLoan: DisbursementLoan | null = null;
    try {
      finalCoreLoan = await this.fineract.getLoan(activeLoan.fineractLoanId!);
    } catch {
      activeLoan.fineractDisbursementStatus = 'RECONCILIATION_REQUIRED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message:
          'Cannot verify final loan status in core banking after disbursement',
      });
    }

    if (
      !finalCoreLoan ||
      finalCoreLoan.status?.code !== 'loanStatusType.active' ||
      finalCoreLoan.summary?.principalOutstanding == null
    ) {
      activeLoan.fineractDisbursementStatus = 'RECONCILIATION_REQUIRED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message:
          'Fineract servicing outstanding is unavailable: core loan is not active or servicing data is unavailable',
      });
    }

    activeLoan.fineractDisbursementStatus = 'DISBURSED';
    const actualDisbursementParts =
      finalCoreLoan.timeline?.actualDisbursementDate;
    if (
      Array.isArray(actualDisbursementParts) &&
      actualDisbursementParts.length >= 3
    ) {
      activeLoan.actualDisbursementDate = new Date(
        Date.UTC(
          actualDisbursementParts[0],
          actualDisbursementParts[1] - 1,
          actualDisbursementParts[2],
        ),
      );
    }
    activeLoan.originalTermSnapshot = captureOriginalTermSnapshot(
      activeLoan.originalTermSnapshot,
      activeLoan.actualDisbursementDate,
      finalCoreLoan,
    );
    activeLoan.outstandingPrincipal = toDecimal128(
      finalCoreLoan.summary.principalOutstanding,
    );
    await activeLoan.save();

    activeLoan.fineractPayoutStatus = 'PROCESSING';
    activeLoan.fineractPayoutAttemptAt = new Date();
    await activeLoan.save();
    try {
      await this.payoutBorrowerSavings(activeLoan);
    } catch (error: unknown) {
      activeLoan.fineractPayoutStatus =
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
          ? 'RECONCILIATION_REQUIRED'
          : 'FAILED';
      await activeLoan.save();
      await this.auditLogs.create([
        {
          action: 'LOAN_BORROWER_PAYOUT_FAILED',
          actorUserId: staffUserId || 'SYSTEM',
          result: 'FAILURE',
          targetId: activeLoan.id,
          targetType: 'LOAN',
          metadata: {
            errorCode:
              error instanceof AppException
                ? error.code
                : ErrorCode.FINANCIAL_TRANSFER_FAILED,
          },
        },
      ]);
      throw error;
    }

    activeLoan.fineractPayoutStatus = 'COMPLETED';
    activeLoan.status = 'ACTIVE';
    activeLoan.activatedAt = activeLoan.actualDisbursementDate ?? new Date();
    await activeLoan.save();
    await this.borrowingCapacity?.releaseApplication(String(activeLoan.id));
    await this.workflow.activateLoanInvestments(activeLoan.id);

    await this.auditLogs.create([
      {
        action: 'LOAN_DISBURSED',
        actorUserId: staffUserId || 'SYSTEM',
        result: 'SUCCESS',
        targetId: activeLoan.id,
        targetType: 'LOAN',
        metadata: { fineractLoanId: activeLoan.fineractLoanId },
      },
    ]);

    const disbursedAt =
      activeLoan.actualDisbursementDate ?? activeLoan.activatedAt ?? new Date();
    const actorRole = staffUserId ? 'ADMIN' : 'SYSTEM';
    const actorId = staffUserId || 'SYSTEM';
    await this.workflow.recordWorkflowEvent({
      aggregateType: 'LOAN',
      aggregateId: String(activeLoan.id),
      eventType: 'LOAN_STATUS_CHANGED',
      actorRole,
      actorId,
      subjectId: String(activeLoan.borrowerId),
      idempotencyKey: `status:ACTIVE:${disbursedAt.toISOString()}`,
      occurredAt: disbursedAt,
      details: { fromStatus: 'FUNDED', toStatus: 'ACTIVE' },
    });
    await this.workflow.recordWorkflowEvent({
      aggregateType: 'LOAN',
      aggregateId: String(activeLoan.id),
      eventType: 'LOAN_DISBURSED',
      actorRole,
      actorId,
      subjectId: String(activeLoan.borrowerId),
      idempotencyKey: `loan-disbursed:${activeLoan.id}`,
      occurredAt: disbursedAt,
      details: {
        amount: String(Math.round(Number(activeLoan.amount.toString()))),
        currency: String(activeLoan.currency ?? 'VND'),
        disbursementHash: sha256Canonical({
          actualDisbursementDate: disbursedAt.toISOString(),
          loanId: String(activeLoan.id),
          amount: String(activeLoan.amount.toString()),
        }),
      },
    });

    await this.notifications.create(
      activeLoan.borrowerId,
      'Giải ngân thành công',
      'Khoản vay đã được giải ngân.',
    );

    return activeLoan;
  }

  private async payoutBorrowerSavings(loan: Loan) {
    if (!this.banking || !this.financialMovements) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    const target = loan.receivingAccountId
      ? await this.fineract.getSavingsAccount(loan.receivingAccountId)
      : await this.banking.getDefaultBankAccount(loan.borrowerId);
    if (!target) throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    const targetIsActive =
      ('active' in target && target.active === true) ||
      target.status?.toUpperCase() === 'ACTIVE';
    if (!targetIsActive) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
    }

    const directMovementKey = `loan-direct-payout:${loan.id}`;
    const directMovement = this.financialMovementModel
      ? await this.financialMovementModel
          .findOne({
            loanId: String(loan.id),
            type: 'BORROWER_DISBURSEMENT',
            idempotencyKey: directMovementKey,
          })
          .lean()
          .exec()
      : null;
    if (directMovement) {
      if (
        loan.contractFlowVersion === 2 ||
        loan.platformFeePolicyVersion != null
      ) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
          {
            message:
              'A custody-only loan was funded through the legacy direct path',
          },
        );
      }
      const transfer = await this.financialMovements.execute(directMovementKey);
      if (!transfer.completed) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      return;
    }

    if (!this.platformFeeSettlement) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
        message: 'Platform fee settlement service is unavailable',
      });
    }
    await this.platformFeeSettlement.settle(loan, target.id);
  }
}
