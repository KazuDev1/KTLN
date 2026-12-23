import { acceptanceMode } from '@config/admin-acceptance';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { releaseAutoInvestRefundExposure } from '@modules/auto-invest/auto-invest-refund-exposure';
import { AutoInvestConfig } from '@modules/auto-invest/schemas/auto-invest-config.schema';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  decimalToSafeNumber,
  decimalToScaledInteger,
  scaledIntegerToDecimal,
  toDecimal128,
} from '@common/utils/decimal.util';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Loan } from './schemas/loan.schema';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { Investment } from '@modules/investment/schemas/investment.schema';
import {
  RefundBatch,
  RefundReason,
} from '@modules/investment/schemas/refund-batch.schema';
import { RefundItem } from '@modules/investment/schemas/refund-item.schema';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { BankingService } from '@modules/banking/banking.service';
import { NotificationService } from '@modules/notification/notification.service';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';

const COMMITTED = ['CONFIRMED', 'ACTIVE', 'COMPLETED'] as const;
const MAX_REFUND_ATTEMPTS = 5;
const REFUND_CLAIM_STALE_MS = 90_000;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class FundingLifecycleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FundingLifecycleService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(RefundBatch.name) private readonly batches: Model<RefundBatch>,
    @InjectModel(RefundItem.name) private readonly items: Model<RefundItem>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly transactions: TransactionManagerService,
    private readonly capacity: BorrowingCapacityService,
    private readonly movements: FinancialMovementService,
    private readonly fineract: FineractService,
    private readonly banking: BankingService,
    private readonly notifications: NotificationService,
    private readonly settings: SystemSettingsService,
    @Optional()
    @InjectModel(AutoInvestConfig.name)
    private readonly autoInvestConfigs?: Model<AutoInvestConfig>,
    @Optional()
    @InjectModel(Contract.name)
    private readonly contracts?: Model<Contract>,
  ) {}

  async staffSummary(loan: Loan) {
    const [policy, positions, batch] = await Promise.all([
      this.settings.getFundingPolicy(),
      this.investments
        .find({ loanId: loan.id })
        .select('id investorId amount status refundState refundBatchId')
        .lean()
        .exec(),
      loan.refundBatchId
        ? this.batches.findOne({ id: loan.refundBatchId }).lean().exec()
        : Promise.resolve(null),
    ]);
    const money = (value: unknown) => {
      if (value == null) return null;
      const number = Number(String(value));
      return Number.isFinite(number) ? number : null;
    };
    const targetAmount = money(loan.amount);
    const fundedAmount = money(loan.fundedAmount);
    return {
      startedAt: loan.fundingStartedAt,
      deadline: loan.fundingExpiresAt,
      durationDays: loan.fundingDurationDays,
      targetAmount,
      fundedAmount,
      remainingAmount:
        targetAmount != null && fundedAmount != null
          ? Math.max(0, targetAmount - fundedAmount)
          : null,
      percentage:
        targetAmount != null && targetAmount > 0 && fundedAmount != null
          ? (fundedAmount / targetAmount) * 100
          : null,
      investorCount: new Set(
        positions
          .filter(
            (item) =>
              ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'TRANSFERRED'].includes(
                item.status,
              ) ||
              (item.status === 'CANCELLED' &&
                Boolean(
                  item.refundBatchId ||
                  (item.refundState && item.refundState !== 'NONE'),
                )),
          )
          .map((item) => item.investorId),
      ).size,
      status: loan.status,
      cancellationReason: loan.cancellationReason,
      refundBatchId: loan.refundBatchId ?? null,
      canExtend:
        policy.allowFundingExtension &&
        loan.status === 'FUNDING' &&
        !!loan.fundingStartedAt &&
        Boolean(loan.fundingExpiresAt) &&
        !loan.refundStartedAt &&
        !loan.refundBatchId,
      canCancel:
        loan.status === 'FUNDING' &&
        !!loan.fundingStartedAt &&
        !loan.refundStartedAt &&
        decimalToScaledInteger(
          loan.reservedFundingAmount ?? toDecimal128(0),
        ) === 0n &&
        targetAmount != null &&
        fundedAmount != null &&
        fundedAmount < targetAmount,
      refund: batch
        ? {
            id: batch.id,
            status: batch.status,
            totalAmount: money(batch.totalAmount),
            refundedAmount: money(batch.refundedAmount),
            pendingAmount: money(batch.pendingAmount),
            failedAmount: money(batch.failedAmount),
            totalItems: batch.totalItems,
            completedItems: batch.completedItems,
            failedItems: batch.failedItems,
            canRetry: batch.status !== 'COMPLETED',
          }
        : null,
    };
  }

  onModuleInit() {
    if (acceptanceMode() !== 'off') {
      this.logger.warn('Funding startup disabled in admin acceptance mode');
      return;
    }
    this.timer = setInterval(() => void this.runWorker(), 60_000);
    this.timer.unref?.();
    void this.runWorker();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async runWorker(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.sendFundingWarnings(now);
      await this.expireDueLoans(now);
      await this.processRefundBatches();
    } catch {
      this.logger.error('Funding lifecycle reconciliation failed');
    } finally {
      this.running = false;
    }
  }

  async expireDueLoans(now = new Date()) {
    const candidates = await this.loans
      .find({
        status: 'FUNDING',
        fundingStartedAt: { $ne: null },
        fundingExpiresAt: { $ne: null, $lte: now },
        $expr: {
          $and: [
            { $lt: ['$fundedAmount', '$amount'] },
            {
              $eq: [
                { $ifNull: ['$reservedFundingAmount', toDecimal128(0)] },
                toDecimal128(0),
              ],
            },
          ],
        },
      })
      .select('id')
      .limit(100)
      .lean()
      .exec();
    for (const candidate of candidates) {
      try {
        await this.cancelWithRefundBatch(
          candidate.id,
          'FUNDING_EXPIRED',
          'SYSTEM',
          'Funding deadline expired before target amount was reached',
          now,
        );
      } catch {
        this.logger.warn('Funding expiry deferred for loan [redacted]');
      }
    }
  }

  async extendFunding(
    loanId: string,
    additionalDays: number,
    reason: string,
    staffId: string,
  ) {
    if (
      !Number.isInteger(additionalDays) ||
      additionalDays < 1 ||
      additionalDays > 365
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'additionalDays must be an integer from 1 to 365',
      });
    }
    const normalizedReason = reason?.trim();
    if (!normalizedReason) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'reason is required',
      });
    }
    const policy = await this.settings.getFundingPolicy();
    if (!policy.allowFundingExtension) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Funding extensions are disabled by system settings',
      });
    }
    const loan = await this.loans
      .findOne({ id: loanId, status: 'FUNDING' })
      .exec();
    if (
      !loan ||
      !loan.fundingExpiresAt ||
      loan.refundStartedAt ||
      loan.refundBatchId
    ) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Only a funding loan without an active refund can be extended',
      });
    }
    const oldExpiresAt = new Date(loan.fundingExpiresAt);
    const newExpiresAt = new Date(
      oldExpiresAt.getTime() + additionalDays * DAY_MS,
    );
    const createdAt = new Date();
    const updated = await this.loans
      .findOneAndUpdate(
        {
          id: loanId,
          status: 'FUNDING',
          fundingStartedAt: { $ne: null },
          fundingExpiresAt: oldExpiresAt,
          refundStartedAt: null,
          refundBatchId: null,
        },
        {
          $set: { fundingExpiresAt: newExpiresAt },
          $push: {
            fundingExtensionHistory: {
              oldExpiresAt,
              additionalDays,
              newExpiresAt,
              staffId,
              reason: normalizedReason,
              createdAt,
            },
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan state changed; funding extension was not applied',
      });
    }
    await this.auditLogs.create({
      action: 'LOAN_FUNDING_EXTENDED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
      metadata: {
        oldExpiresAt,
        additionalDays,
        newExpiresAt,
        reason: normalizedReason,
      },
    });
    return updated;
  }

  async cancelFunding(loanId: string, staffId: string, reason: string) {
    const normalizedReason = reason?.trim();
    if (!normalizedReason) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'reason is required',
      });
    }
    return this.cancelWithRefundBatch(
      loanId,
      'ADMIN_CANCELLED',
      staffId,
      normalizedReason,
      new Date(),
    );
  }

  async retryRefundBatch(batchId: string, actorUserId: string) {
    const batch = await this.batches.findOne({ id: batchId }).exec();
    if (!batch) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    await this.processBatch(batch, true);
    const refreshed = await this.batches.findOne({ id: batchId }).exec();
    await this.auditLogs.create({
      action: 'FUNDING_REFUND_BATCH_RETRIED',
      actorUserId,
      result: 'SUCCESS',
      targetId: batchId,
      targetType: 'REFUND_BATCH',
      metadata: { loanId: batch.loanId, status: refreshed?.status ?? null },
    });
    return refreshed;
  }

  /**
   * Signing cancellation commits first. A crash between that decision and
   * this call is safe: the worker resumes by loan and reason, reusing the
   * batch and each investment's original transfer reference.
   */
  async cancelUnsignedAgreement(
    loanId: string,
    reason: 'SIGNING_DECLINED' | 'SIGNING_EXPIRED',
  ) {
    return this.cancelWithRefundBatch(
      loanId,
      reason,
      'SYSTEM',
      reason === 'SIGNING_DECLINED'
        ? 'A participant declined the agreement'
        : 'The signing deadline passed before all signatures were received',
      new Date(),
    );
  }

  async refundInvestment(investmentId: string, _actorUserId: string) {
    const investment = await this.investments
      .findOne({ id: investmentId })
      .exec();
    if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    const loan = await this.loans.findOne({ id: investment.loanId }).exec();
    if (!loan || loan.status !== 'STOPPED') {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
        message:
          'Investment can only be refunded after loan cancellation or rejection',
      });
    }
    if (
      investment.status === 'CANCELLED' &&
      investment.refundState === 'REFUNDED'
    )
      return investment;
    const reason: RefundReason = loan.cancellationReason ?? 'ADMIN_CANCELLED';
    const batch = await this.transactions.runInTransaction(async (session) => {
      const current = await this.loans
        .findOne({ id: loan.id })
        .session(session)
        .exec();
      if (!current || current.status !== 'STOPPED') {
        throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
      }
      const refundBatch = await this.ensureRefundBatch(
        current,
        reason,
        session,
      );
      if (current.refundBatchId !== refundBatch.id) {
        current.refundBatchId = refundBatch.id;
        current.refundStartedAt = current.refundStartedAt ?? new Date();
        await current.save({ session });
      }
      return refundBatch;
    });
    await this.notifyRefundStarted(batch);
    await this.processBatch(batch, false);
    const refreshed = await this.investments
      .findOne({ id: investmentId })
      .exec();
    if (!refreshed) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    return refreshed;
  }

  private async cancelWithRefundBatch(
    loanId: string,
    reason: RefundReason,
    actorUserId: string,
    note: string,
    now: Date,
  ) {
    const result = await this.transactions.runInTransaction(async (session) => {
      const loan = await this.loans
        .findOne({ id: loanId })
        .session(session)
        .exec();
      if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

      if (loan.status === 'STOPPED' && loan.cancellationReason === reason) {
        const batch = await this.ensureRefundBatch(loan, reason, session);
        return { loan, batch, transitioned: false };
      }
      const signingStatus =
        reason === 'SIGNING_DECLINED'
          ? 'DECLINED'
          : reason === 'SIGNING_EXPIRED'
            ? 'EXPIRED'
            : null;
      if (signingStatus) {
        if (
          loan.status !== 'FUNDED' ||
          loan.contractFlowVersion !== 2 ||
          loan.signingStatus !== signingStatus ||
          loan.disbursementStatus ||
          loan.disbursementStartedAt ||
          loan.disbursedAt ||
          loan.fineractDisbursementStatus ||
          loan.fineractPayoutStatus ||
          !this.contracts
        ) {
          throw new AppException(ErrorCode.LOAN_STATE_INVALID);
        }
        const agreement = await this.contracts
          .findOne({ loanId, type: 'LOAN', scope: 'FUNDED', flowVersion: 2 })
          .sort({ version: -1 })
          .session(session)
          .exec();
        if (
          agreement?.status !== 'CANCELLED' ||
          agreement.signingStatus !== signingStatus ||
          agreement.finalizedAt
        ) {
          throw new AppException(ErrorCode.CONTRACT_STATE_INVALID);
        }
      } else if (loan.status !== 'FUNDING' || !loan.fundingStartedAt) {
        if (reason === 'FUNDING_EXPIRED' && loan.status === 'FUNDED') {
          return { loan, batch: null, transitioned: false };
        }
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message: 'Only a loan currently in FUNDING can be cancelled',
        });
      }
      if (
        reason === 'FUNDING_EXPIRED' &&
        (!loan.fundingExpiresAt || loan.fundingExpiresAt > now)
      ) {
        return { loan, batch: null, transitioned: false };
      }
      const reserved = decimalToScaledInteger(
        loan.reservedFundingAmount ?? toDecimal128(0),
      );
      if (reserved > 0n) {
        throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
          message:
            'Funding reservations are still processing; cancellation is deferred',
        });
      }
      const funded = decimalToScaledInteger(
        loan.fundedAmount ?? toDecimal128(0),
      );
      const target = decimalToScaledInteger(loan.amount);
      if (signingStatus && funded !== target) {
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      }
      if (!signingStatus && funded >= target) {
        const promoted = await this.loans
          .findOneAndUpdate(
            {
              id: loanId,
              status: 'FUNDING',
              fundingStartedAt: { $ne: null },
              fundedAmount: loan.fundedAmount,
            },
            { $set: { status: 'FUNDED' } },
            { returnDocument: 'after', session },
          )
          .exec();
        return { loan: promoted ?? loan, batch: null, transitioned: false };
      }

      const cancelled = await this.loans
        .findOneAndUpdate(
          {
            id: loanId,
            ...(signingStatus
              ? {
                  status: 'FUNDED',
                  contractFlowVersion: 2,
                  signingStatus,
                  disbursementStatus: null,
                  disbursementStartedAt: null,
                  disbursedAt: null,
                  fineractDisbursementStatus: null,
                  fineractPayoutStatus: null,
                }
              : { status: 'FUNDING', fundingStartedAt: { $ne: null } }),
            ...(reason === 'FUNDING_EXPIRED'
              ? { fundingExpiresAt: { $lte: now } }
              : {}),
            $expr: {
              $and: [
                signingStatus
                  ? { $eq: ['$fundedAmount', '$amount'] }
                  : { $lt: ['$fundedAmount', '$amount'] },
                {
                  $eq: [
                    { $ifNull: ['$reservedFundingAmount', toDecimal128(0)] },
                    toDecimal128(0),
                  ],
                },
              ],
            },
          },
          {
            $set: {
              status: 'STOPPED',
              cancellationReason: reason,
              cancelledAt: now,
              cancelledBy: actorUserId,
              cancellationNote: note,
              refundStartedAt: now,
              ...(signingStatus && {
                fundedOrchestrationStep: 'CANCELLED',
                fundedOrchestrationStatus: null,
              }),
            },
          },
          { returnDocument: 'after', session },
        )
        .exec();
      if (!cancelled) {
        const current = await this.loans
          .findOne({ id: loanId })
          .session(session)
          .exec();
        if (current?.status === 'FUNDED')
          return { loan: current, batch: null, transitioned: false };
        if (
          current?.status === 'STOPPED' &&
          current.cancellationReason === reason
        ) {
          const batch = await this.ensureRefundBatch(current, reason, session);
          return { loan: current, batch, transitioned: false };
        }
        return { loan: current ?? loan, batch: null, transitioned: false };
      }
      const batch = await this.ensureRefundBatch(cancelled, reason, session);
      cancelled.refundBatchId = batch.id;
      await cancelled.save({ session });
      // Release the borrower's reservation in the same transaction as the
      // cancellation. If release fails, both changes roll back and the worker
      // can safely retry the loan.
      await this.capacity.releaseApplication(loanId, { session });
      await this.auditLogs.create(
        [
          {
            action:
              reason === 'FUNDING_EXPIRED'
                ? 'LOAN_FUNDING_EXPIRED'
                : 'LOAN_FUNDING_CANCELLED',
            actorUserId,
            result: 'SUCCESS',
            targetId: loanId,
            targetType: 'LOAN',
            metadata: {
              reason,
              refundBatchId: batch.id,
              fundedAmount: decimalToSafeNumber(cancelled.fundedAmount),
              note,
            },
          },
        ],
        { session, ordered: true },
      );
      return { loan: cancelled, batch, transitioned: true };
    });

    if (result.transitioned) {
      await this.notifyLoanExpiredOrCancelled(
        result.loan,
        result.batch,
        reason,
      );
    }
    if (result.batch) {
      await this.notifyRefundStarted(result.batch);
      await this.processBatch(result.batch, false);
    }
    return result.batch
      ? this.batches.findOne({ id: result.batch.id }).exec()
      : result.loan;
  }

  private async ensureRefundBatch(
    loan: Loan,
    reason: RefundReason,
    session: any,
  ) {
    let batch = await this.batches
      .findOne({ loanId: loan.id, reason })
      .session(session)
      .exec();
    if (!batch) {
      batch = new this.batches({
        loanId: loan.id,
        reason,
        totalAmount: toDecimal128(0),
        refundedAmount: toDecimal128(0),
        failedAmount: toDecimal128(0),
        pendingAmount: toDecimal128(0),
        status: 'PENDING',
        startedAt: new Date(),
        totalItems: 0,
        completedItems: 0,
        failedItems: 0,
      });
      await batch.save({ session });
    }
    const investments = await this.investments
      .find({ loanId: loan.id, status: { $in: [...COMMITTED] } })
      .session(session)
      .exec();
    if (loan.contractFlowVersion === 2 && !loan.refundBatchId) {
      const total = investments.reduce(
        (sum, investment) => sum + decimalToScaledInteger(investment.amount),
        0n,
      );
      if (
        total !== decimalToScaledInteger(loan.fundedAmount) ||
        investments.some(
          (investment) =>
            investment.fundingPath !== 'CUSTODY' ||
            investment.fundingState !== 'CONFIRMED',
        )
      ) {
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      }
    }
    for (const investment of investments) {
      if (loan.contractFlowVersion === 2)
        investment.contractStatus = 'CANCELLED';
      const refunded = decimalToScaledInteger(
        investment.refundedAmount ?? toDecimal128(0),
      );
      const amount = decimalToScaledInteger(investment.amount);
      const refundAmount = amount > refunded ? amount - refunded : 0n;
      if (refundAmount <= 0n) continue;

      // Reconcile the legacy per-investment refund key before creating a new
      // batch item, so a timeout after an old successful transfer is not paid twice.
      const previousMovement = await this.movements.get(
        `investment-refund:${investment.id}`,
      );
      if (previousMovement?.status === 'COMPLETED') {
        investment.refundMovementId = previousMovement.id;
        investment.refundedAmount = investment.amount;
        investment.refundedAt = previousMovement.completedAt ?? new Date();
        investment.status = 'CANCELLED';
        investment.refundState = 'REFUNDED';
        investment.refundBatchId = batch.id;
        investment.refundReason = reason;
        await investment.save({ session });
        const currentLoan = await this.loans
          .findOne({ id: loan.id })
          .session(session)
          .exec();
        if (currentLoan) {
          const loanFunded = decimalToScaledInteger(
            currentLoan.fundedAmount ?? toDecimal128(0),
          );
          currentLoan.fundedAmount = scaledIntegerToDecimal(
            loanFunded > amount ? loanFunded - amount : 0n,
          );
          await currentLoan.save({ session });
        }
        continue;
      }

      await this.items
        .updateOne(
          { batchId: batch.id, investmentId: investment.id },
          {
            $setOnInsert: {
              batchId: batch.id,
              loanId: loan.id,
              investmentId: investment.id,
              investorId: investment.investorId,
              sourceAccountId: this.fineract.getSettlementSavingsAccountId(),
              destinationAccountId: null,
              preferredDestinationAccountId:
                investment.sourceSavingsAccountId ?? null,
              currency: loan.currency ?? 'VND',
              amount: scaledIntegerToDecimal(refundAmount),
              externalReference: `FUNDING_REFUND:${loan.id}:${investment.id}`,
              status: 'PENDING',
              retryCount: 0,
            },
          },
          { upsert: true, session },
        )
        .exec();
      investment.status = 'CANCELLED';
      investment.refundState = 'PENDING';
      investment.refundBatchId = batch.id;
      investment.refundReason = reason;
      await investment.save({ session });
    }
    const items = await this.items
      .find({ batchId: batch.id })
      .session(session)
      .exec();
    let total = 0n;
    let refundedTotal = 0n;
    let failedTotal = 0n;
    let pendingTotal = 0n;
    let completedItems = 0;
    let failedItems = 0;
    for (const item of items) {
      const itemAmount = decimalToScaledInteger(item.amount);
      total += itemAmount;
      if (item.status === 'COMPLETED') {
        refundedTotal += itemAmount;
        completedItems += 1;
      } else if (
        item.status === 'FAILED' ||
        item.status === 'RECONCILIATION_REQUIRED'
      ) {
        failedTotal += itemAmount;
        failedItems += 1;
      } else pendingTotal += itemAmount;
    }
    batch.totalAmount = scaledIntegerToDecimal(total);
    batch.refundedAmount = scaledIntegerToDecimal(refundedTotal);
    batch.failedAmount = scaledIntegerToDecimal(failedTotal);
    batch.pendingAmount = scaledIntegerToDecimal(pendingTotal);
    batch.totalItems = items.length;
    batch.completedItems = completedItems;
    batch.failedItems = failedItems;
    if (items.length === 0) {
      batch.status = 'COMPLETED';
      batch.pendingAmount = toDecimal128(0);
      batch.completedAt = new Date();
    }
    await batch.save({ session });
    return batch;
  }

  async processRefundBatches() {
    const batches = await this.batches
      .find({ status: { $in: ['PENDING', 'PROCESSING', 'PARTIALLY_FAILED'] } })
      .sort({ createdAt: 1 })
      .limit(50)
      .exec();
    for (const batch of batches) await this.processBatch(batch, false);
  }

  private async processBatch(batch: RefundBatch, forceReconciliation: boolean) {
    const staleBefore = new Date(Date.now() - REFUND_CLAIM_STALE_MS);
    const retryStatuses: any[] = [
      { status: 'PENDING' },
      { status: 'FAILED', retryCount: { $lt: MAX_REFUND_ATTEMPTS } },
      { status: 'PROCESSING', updatedAt: { $lt: staleBefore } },
    ];
    if (forceReconciliation)
      retryStatuses.push({ status: 'RECONCILIATION_REQUIRED' });
    const retryable = await this.items
      .find({ batchId: batch.id, $or: retryStatuses })
      .sort({ createdAt: 1 })
      .limit(100)
      .exec();
    for (const item of retryable)
      await this.processRefundItem(item.id, forceReconciliation);
    await this.refreshBatch(batch.id);
  }

  private async processRefundItem(
    itemId: string,
    forceReconciliation: boolean,
  ) {
    const staleBefore = new Date(Date.now() - REFUND_CLAIM_STALE_MS);
    const retryable: any[] = [
      { status: 'PENDING' },
      { status: 'FAILED', retryCount: { $lt: MAX_REFUND_ATTEMPTS } },
      { status: 'PROCESSING', updatedAt: { $lt: staleBefore } },
    ];
    if (forceReconciliation)
      retryable.push({ status: 'RECONCILIATION_REQUIRED' });
    const item = await this.items
      .findOneAndUpdate(
        { id: itemId, $or: retryable },
        {
          $set: { status: 'PROCESSING', errorCode: null, errorMessage: null },
          $inc: { retryCount: 1 },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!item) return;

    const destination = await this.resolveDestination(
      item.investorId,
      item.preferredDestinationAccountId ?? '',
    );
    if (!destination) {
      await this.items
        .updateOne(
          { id: item.id, status: 'PROCESSING' },
          {
            $set: {
              status: 'RECONCILIATION_REQUIRED',
              errorCode: 'NO_ACTIVE_OWNED_INVESTOR_ACCOUNT',
              errorMessage:
                'No active savings account owned by the investor is available',
            },
          },
        )
        .exec();
      await this.investments
        .updateOne(
          { id: item.investmentId, refundState: { $ne: 'REFUNDED' } },
          {
            $set: {
              status: 'CANCELLED',
              refundState: 'RECONCILIATION_REQUIRED',
            },
          },
        )
        .exec();
      await this.notifications
        .createOnce(
          `funding-refund-reconciliation:${item.batchId}:${item.investmentId}`,
          item.investorId,
          'Hoàn tiền đang được đối soát',
          'Khoản hoàn cần được kiểm tra thêm. Tiền của bạn chưa được đánh dấu là đã mất.',
          'INVESTMENT_REFUND',
          {
            loanId: item.loanId,
            batchId: item.batchId,
            investmentId: item.investmentId,
          },
        )
        .catch(() => undefined);
      await this.refreshBatch(item.batchId);
      return;
    }
    await this.items
      .updateOne(
        { id: item.id, status: 'PROCESSING' },
        { $set: { destinationAccountId: destination.id } },
      )
      .exec();
    try {
      await this.movements.createPending({
        amount: decimalToSafeNumber(item.amount),
        currency: item.currency ?? 'VND',
        fromSavingsAccountId: item.sourceAccountId,
        fromUserId: null,
        idempotencyKey: item.externalReference,
        investmentId: item.investmentId,
        loanId: item.loanId,
        toSavingsAccountId: destination.id,
        toUserId: item.investorId,
        type: 'INVESTMENT_REFUND',
      });
      const result = await this.movements.execute(item.externalReference);
      if (!result.completed)
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      await this.completeRefundItem(
        item.id,
        result.movement.id,
        destination.id,
      );
    } catch (error) {
      const movement = await this.movements
        .get(item.externalReference)
        .catch(() => null);
      if (movement?.status === 'COMPLETED') {
        await this.completeRefundItem(item.id, movement.id, destination.id);
      } else {
        const reconciliation = item.retryCount >= MAX_REFUND_ATTEMPTS;
        await this.items
          .updateOne(
            { id: item.id, status: 'PROCESSING' },
            {
              $set: {
                status: reconciliation ? 'RECONCILIATION_REQUIRED' : 'FAILED',
                errorCode:
                  error instanceof AppException
                    ? error.code
                    : ErrorCode.FINANCIAL_TRANSFER_FAILED,
                errorMessage:
                  error instanceof AppException
                    ? error.code
                    : 'Refund transfer failed',
              },
            },
          )
          .exec();
        if (reconciliation) {
          await this.investments
            .updateOne(
              { id: item.investmentId, refundState: { $ne: 'REFUNDED' } },
              {
                $set: {
                  status: 'CANCELLED',
                  refundState: 'RECONCILIATION_REQUIRED',
                },
              },
            )
            .exec();
          await this.notifications
            .createOnce(
              `funding-refund-reconciliation:${item.batchId}:${item.investmentId}`,
              item.investorId,
              'Hoàn tiền đang được đối soát',
              'Khoản hoàn cần được kiểm tra thêm. Tiền của bạn chưa được đánh dấu là đã mất.',
              'INVESTMENT_REFUND',
              {
                loanId: item.loanId,
                batchId: item.batchId,
                investmentId: item.investmentId,
              },
            )
            .catch(() => undefined);
        }
      }
    }
    await this.refreshBatch(item.batchId);
  }

  private async resolveDestination(
    investorId: string,
    preferredAccountId: string,
  ) {
    const client = await this.fineract.findClient(investorId).catch(() => null);
    if (!client) return null;
    const fallback = await this.banking
      .getDefaultBankAccount(investorId)
      .catch(() => null);
    const candidates = [
      ...new Set(
        [preferredAccountId, fallback?.id].filter(Boolean) as string[],
      ),
    ];
    for (const id of candidates) {
      const account = await this.fineract
        .getSavingsAccount(id)
        .catch(() => null);
      if (
        !account ||
        (account.active !== true && account.status?.toUpperCase() !== 'ACTIVE')
      )
        continue;
      const owned =
        account.clientId === String(client.id) ||
        (await this.fineract
          .verifySavingsAccountOwnership(String(client.id), id)
          .catch(() => false));
      if (owned) return account;
    }
    return null;
  }

  private async completeRefundItem(
    itemId: string,
    movementId: string,
    destinationAccountId: string,
  ) {
    let investorId: string | null = null;
    await this.transactions.runInTransaction(async (session) => {
      const item = await this.items
        .findOne({ id: itemId, status: 'PROCESSING' })
        .session(session)
        .exec();
      if (!item) return;
      const investment = await this.investments
        .findOne({ id: item.investmentId })
        .session(session)
        .exec();
      if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
      if (investment.refundState !== 'REFUNDED') {
        const refunded = decimalToScaledInteger(
          investment.refundedAmount ?? toDecimal128(0),
        );
        const amount = decimalToScaledInteger(item.amount);
        investment.refundedAmount = scaledIntegerToDecimal(refunded + amount);
        investment.refundedAt = new Date();
        investment.refundMovementId = movementId;
        investment.refundBatchId = item.batchId;
        const batch = await this.batches
          .findOne({ id: item.batchId })
          .session(session)
          .exec();
        investment.refundReason = batch?.reason ?? 'FUNDING_EXPIRED';
        if (
          decimalToScaledInteger(investment.refundedAmount) >=
          decimalToScaledInteger(investment.amount)
        ) {
          investment.status = 'CANCELLED';
          investment.refundState = 'REFUNDED';
          await releaseAutoInvestRefundExposure(
            this.autoInvestConfigs,
            investment,
            session,
          );
        }
        await investment.save({ session });
        const loan = await this.loans
          .findOne({ id: item.loanId })
          .session(session)
          .exec();
        if (loan) {
          const funded = decimalToScaledInteger(
            loan.fundedAmount ?? toDecimal128(0),
          );
          loan.fundedAmount = scaledIntegerToDecimal(
            funded > amount ? funded - amount : 0n,
          );
          await loan.save({ session });
        }
        await this.auditLogs.create(
          [
            {
              action: 'INVESTMENT_REFUNDED',
              actorUserId: 'SYSTEM',
              result: 'SUCCESS',
              targetId: investment.id,
              targetType: 'INVESTMENT',
              metadata: {
                batchId: item.batchId,
                movementId,
                externalReference: item.externalReference,
              },
            },
          ],
          { session, ordered: true },
        );
      }
      investorId = investment.investorId;
      item.destinationAccountId = destinationAccountId;
      item.movementId = movementId;
      item.status = 'COMPLETED';
      item.errorCode = null;
      item.errorMessage = null;
      item.completedAt = new Date();
      await item.save({ session });
    });
    if (investorId) {
      const item = await this.items.findOne({ id: itemId }).lean().exec();
      if (item) {
        await this.notifications
          .createOnce(
            `funding-refund-completed:${item.batchId}:${item.investmentId}`,
            investorId,
            'Đã hoàn tiền đầu tư',
            `Khoản hoàn ${decimalToSafeNumber(item.amount).toLocaleString('vi-VN')} ₫ đã được chuyển về tài khoản tiết kiệm.`,
            'INVESTMENT_REFUND',
            {
              loanId: item.loanId,
              batchId: item.batchId,
              investmentId: item.investmentId,
              movementId,
            },
          )
          .catch(() => undefined);
      }
    }
  }

  private async refreshBatch(batchId: string) {
    const [batch, items] = await Promise.all([
      this.batches.findOne({ id: batchId }).exec(),
      this.items.find({ batchId }).exec(),
    ]);
    if (!batch) return;
    let refunded = 0n;
    let failed = 0n;
    let pending = 0n;
    let completedItems = 0;
    let failedItems = 0;
    let processing = false;
    let requiresReconciliation = false;
    for (const item of items) {
      const amount = decimalToScaledInteger(item.amount);
      if (item.status === 'COMPLETED') {
        refunded += amount;
        completedItems += 1;
      } else if (
        item.status === 'FAILED' ||
        item.status === 'RECONCILIATION_REQUIRED'
      ) {
        failed += amount;
        failedItems += 1;
        if (item.status === 'RECONCILIATION_REQUIRED')
          requiresReconciliation = true;
      } else {
        pending += amount;
        if (item.status === 'PROCESSING') processing = true;
      }
    }
    batch.refundedAmount = scaledIntegerToDecimal(refunded);
    batch.failedAmount = scaledIntegerToDecimal(failed);
    batch.pendingAmount = scaledIntegerToDecimal(pending);
    batch.totalAmount = scaledIntegerToDecimal(refunded + failed + pending);
    batch.totalItems = items.length;
    batch.completedItems = completedItems;
    batch.failedItems = failedItems;
    if (completedItems === items.length) {
      batch.status = 'COMPLETED';
      batch.completedAt = batch.completedAt ?? new Date();
    } else if (requiresReconciliation) batch.status = 'RECONCILIATION_REQUIRED';
    else if (failedItems > 0) batch.status = 'PARTIALLY_FAILED';
    else if (processing || completedItems > 0) batch.status = 'PROCESSING';
    else batch.status = 'PENDING';
    batch.startedAt = batch.startedAt ?? new Date();
    await batch.save();
  }

  private async notifyLoanExpiredOrCancelled(
    loan: Loan,
    batch: RefundBatch | null,
    reason: RefundReason,
  ) {
    const expired = reason === 'FUNDING_EXPIRED';
    const signingFailure =
      reason === 'SIGNING_DECLINED'
        ? 'Một bên đã từ chối ký hợp đồng.'
        : reason === 'SIGNING_EXPIRED'
          ? 'Hợp đồng hết hạn khi chưa đủ chữ ký.'
          : null;
    const title = expired
      ? 'Gọi vốn không thành công'
      : 'Khoản vay đã được hủy';
    const body = signingFailure
      ? signingFailure + ' Khoản vay đã được hủy và chưa giải ngân.'
      : expired
        ? `Khoản vay không đạt đủ số vốn trong thời hạn ${loan.fundingDurationDays || 30} ngày.`
        : 'Khoản vay gọi vốn đã được hủy. Khoản đầu tư đủ điều kiện đang được hoàn trả.';
    await this.notifications
      .createOnce(
        `funding-expired-borrower:${loan.id}`,
        loan.borrowerId,
        title,
        body,
        'LOAN_FUNDING',
        { loanId: loan.id, reason, refundBatchId: batch?.id ?? null },
      )
      .catch(() => undefined);
    if (expired) {
      await this.notifications
        .createOnce(
          `funding-cancelled-borrower:${loan.id}`,
          loan.borrowerId,
          'Khoản vay đã bị hủy',
          'Khoản vay đã hết thời hạn gọi vốn và không được giải ngân.',
          'LOAN_FUNDING',
          { loanId: loan.id, reason, refundBatchId: batch?.id ?? null },
        )
        .catch(() => undefined);
    }
    const investors = await this.investments
      .find({ loanId: loan.id, status: { $in: [...COMMITTED, 'CANCELLED'] } })
      .distinct('investorId')
      .exec();
    await Promise.all(
      investors.map((investorId: string) =>
        this.notifications
          .createOnce(
            `funding-expired-investor:${loan.id}:${investorId}`,
            investorId,
            title,
            (signingFailure ??
              (expired
                ? 'Khoản vay đã hết hạn gọi vốn.'
                : 'Khoản vay đã được hủy.')) +
              ' Tiền đầu tư đang được hoàn về tài khoản của bạn.',
            'LOAN_FUNDING',
            { loanId: loan.id, reason, refundBatchId: batch?.id ?? null },
          )
          .catch(() => undefined),
      ),
    );
  }

  private async notifyRefundStarted(batch: RefundBatch) {
    const investorIds = await this.items
      .find({ batchId: batch.id })
      .distinct('investorId')
      .exec();
    await Promise.all(
      investorIds.map((investorId: string) =>
        this.notifications
          .createOnce(
            `funding-refund-started:${batch.id}:${investorId}`,
            investorId,
            'Đang hoàn tiền đầu tư',
            'Yêu cầu hoàn tiền đang được xử lý. Tiến độ hoàn tiền được cập nhật trong khoản đầu tư.',
            'INVESTMENT_REFUND',
            { loanId: batch.loanId, batchId: batch.id },
          )
          .catch(() => undefined),
      ),
    );
  }

  private async sendFundingWarnings(now: Date) {
    const threeDays = new Date(now.getTime() + 3 * DAY_MS);
    const oneDay = new Date(now.getTime() + DAY_MS);
    const urgent = await this.loans
      .find({
        status: 'FUNDING',
        fundingStartedAt: { $ne: null },
        fundingExpiresAt: { $gt: now, $lte: oneDay },
        fundingOneDayNoticeSentAt: null,
      })
      .select('id borrowerId fundingExpiresAt fundingDurationDays')
      .limit(100)
      .exec();
    for (const loan of urgent) {
      const claimed = await this.loans
        .updateOne(
          {
            id: loan.id,
            status: 'FUNDING',
            fundingStartedAt: { $ne: null },
            fundingOneDayNoticeSentAt: null,
          },
          { $set: { fundingOneDayNoticeSentAt: now } },
        )
        .exec();
      if ((claimed.modifiedCount ?? 0) > 0) {
        await this.notifications
          .createOnce(
            `funding-warning-1d:${loan.id}`,
            loan.borrowerId,
            'Gọi vốn còn 1 ngày',
            'Khoản vay của bạn còn 1 ngày để đạt đủ vốn.',
            'LOAN_FUNDING',
            { loanId: loan.id, fundingExpiresAt: loan.fundingExpiresAt },
          )
          .catch(() => undefined);
      }
    }
    const upcoming = await this.loans
      .find({
        status: 'FUNDING',
        fundingStartedAt: { $ne: null },
        fundingExpiresAt: { $gt: oneDay, $lte: threeDays },
        fundingThreeDayNoticeSentAt: null,
      })
      .select('id borrowerId fundingExpiresAt')
      .limit(100)
      .exec();
    for (const loan of upcoming) {
      const claimed = await this.loans
        .updateOne(
          {
            id: loan.id,
            status: 'FUNDING',
            fundingStartedAt: { $ne: null },
            fundingThreeDayNoticeSentAt: null,
          },
          { $set: { fundingThreeDayNoticeSentAt: now } },
        )
        .exec();
      if ((claimed.modifiedCount ?? 0) > 0) {
        await this.notifications
          .createOnce(
            `funding-warning-3d:${loan.id}`,
            loan.borrowerId,
            'Gọi vốn còn 3 ngày',
            'Khoản vay của bạn còn 3 ngày để đạt đủ vốn.',
            'LOAN_FUNDING',
            { loanId: loan.id, fundingExpiresAt: loan.fundingExpiresAt },
          )
          .catch(() => undefined);
      }
    }
  }
}
