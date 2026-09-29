import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { NotificationService } from '@modules/notification/notification.service';
import { OverdueCreditScoreService } from '@modules/credit-score/overdue-credit-score.service';
import type {
  OverdueConfiguration,
  OverdueRepaymentStatus,
} from '@modules/system-settings/overdue-policy.types';
import { OverduePolicyService } from '@modules/system-settings/overdue-policy.service';
import { FineractService } from '@modules/fineract/fineract.service';
import type { FineractLoanCharge } from '@integrations/integration.types';
import { calculateOverdueInstallment, utcDay } from './overdue-calculator';
import { OverdueLedger } from './schemas/overdue-ledger.schema';
import type { Loan } from './schemas/loan.schema';

type Period = {
  period?: number;
  dueDate?: number[];
  principalDue?: number;
  interestDue?: number;
  principalPaid?: number;
  interestPaid?: number;
  penaltyChargesDue?: number;
  penaltyChargesPaid?: number;
};

const DAY_MS = 86_400_000;

function dateFromCore(value: number[] | undefined): Date | null {
  if (!value || value.length < 3) return null;
  const [year, month, day] = value;
  if (![year, month, day].every(Number.isInteger)) return null;
  const result = new Date(Date.UTC(year, month - 1, day));
  return Number.isNaN(result.getTime()) ? null : result;
}

function amount(value: unknown): number {
  const result = Math.round(Number(value ?? 0));
  return Number.isSafeInteger(result) && result >= 0 ? result : 0;
}

@Injectable()
export class OverdueServicingService {
  private readonly logger = new Logger(OverdueServicingService.name);
  constructor(
    @InjectModel(OverdueLedger.name)
    private readonly ledger: Model<OverdueLedger>,
    private readonly policies: OverduePolicyService,
    private readonly scores: OverdueCreditScoreService,
    private readonly notifications: NotificationService,
    private readonly fineract: FineractService,
  ) {}

  async configurationForLoan(loan: Loan): Promise<OverdueConfiguration> {
    const snapshot = loan.overduePolicySnapshot as OverdueConfiguration | null;
    if (snapshot?.tiers?.length) {
      // Older loan snapshots predate these switches and monotonic revisions.
      // Treat absent switches as enabled to preserve their existing behavior.
      const revisionFromVersion = /^overdue-v(\d+)$/.exec(
        snapshot.tierRuleVersion,
      )?.[1];
      return {
        ...snapshot,
        revision: Number.isSafeInteger(snapshot.revision) && snapshot.revision > 0
          ? snapshot.revision
          : Number(revisionFromVersion) || 1,
        enabled: typeof snapshot.enabled === 'boolean' ? snapshot.enabled : true,
        penaltyEnabled: typeof snapshot.penaltyEnabled === 'boolean'
          ? snapshot.penaltyEnabled
          : true,
        tiers: snapshot.tiers.map((tier) => ({ ...tier })),
      };
    }
    if (loan.penaltyRuleVersion && loan.legalPolicyVersion) {
      return this.policies.getOverdueConfigurationByVersion(
        loan.penaltyRuleVersion,
        loan.legalPolicyVersion,
      );
    }
    return this.policies.getOverdueConfiguration();
  }

  async project(loan: Loan, coreLoan: { repaymentSchedule?: { periods?: Period[] } }, asOf = new Date()) {
    const config = await this.configurationForLoan(loan);
    const periods = (coreLoan.repaymentSchedule?.periods ?? [])
      .filter((period) => Number(period.period) > 0);
    const ledgerRows = await this.ledger
      .find({ loanId: loan.id })
      .sort({ asOfDate: -1 })
      .lean()
      .exec();
    const checkpoints = new Map<number, OverdueLedger>();
    for (const entry of ledgerRows) {
      if (!checkpoints.has(entry.installmentNumber)) {
        checkpoints.set(entry.installmentNumber, entry as OverdueLedger);
      }
    }
    const annualRate = Number(loan.annualInterestRate?.toString() ?? 0);
    const installments = periods.flatMap((period) => {
      const dueDate = dateFromCore(period.dueDate);
      if (!dueDate) return [];
      const installmentNumber = Number(period.period);
      const previous = checkpoints.get(installmentNumber);
      const policyEffectiveAt = loan.overdueAccrualEffectiveAt ?? asOf;
      const chargeStart = utcDay(policyEffectiveAt) > utcDay(dueDate)
        ? policyEffectiveAt
        : dueDate;
      const accrualDays = Math.max(
        0,
        Math.floor((utcDay(asOf) - utcDay(chargeStart)) / DAY_MS) - config.gracePeriodDays,
      );
      const calculation = calculateOverdueInstallment(
        {
          installmentNumber,
          dueDate,
          principalDue: amount(period.principalDue),
          interestDue: amount(period.interestDue),
          principalPaid: amount(period.principalPaid),
          interestPaid: amount(period.interestPaid),
          previouslyAccrued: previous?.accruedAmount ?? 0,
          previouslyAccruedPrincipalInterest: previous?.overduePrincipalInterest ?? 0,
          previouslyAccruedLateInterest: previous?.lateInterestOnUnpaidInterest ?? 0,
          previouslyAccruedPrincipalInterestExact:
            previous?.overduePrincipalInterestExact ?? previous?.overduePrincipalInterest ?? 0,
          previouslyAccruedLateInterestExact:
            previous?.lateInterestOnUnpaidInterestExact ?? previous?.lateInterestOnUnpaidInterest ?? 0,
          accrualDays,
          previouslyAccrualDays: previous?.accrualDays ?? 0,
          originalOverdueBase: previous?.originalOverdueBase,
        },
        annualRate,
        config,
        asOf,
      );
      const providerPenaltyOutstanding = Math.max(
        0,
        amount(period.penaltyChargesDue) - amount(period.penaltyChargesPaid),
      );
      const installmentLedger = ledgerRows.filter(
        (entry) => entry.installmentNumber === installmentNumber,
      );
      const currentRowExists = installmentLedger.some(
        (entry) => new Date(entry.asOfDate).getTime() === utcDay(asOf),
      );
      const localOutstanding = installmentLedger.reduce((sum, entry) => {
        if (entry.collectionStatus === 'POSTED' || entry.collectionStatus === 'PAID') {
          return sum + amount(entry.outstandingAmount);
        }
        if (entry.collectionStatus === 'PROJECTED' || entry.collectionStatus === 'POSTING') {
          return sum + amount(entry.accruedDelta);
        }
        return sum;
      }, 0);
      const unpostedOutstanding = installmentLedger.reduce(
        (sum, entry) => sum + (
          entry.collectionStatus === 'PROJECTED' || entry.collectionStatus === 'POSTING'
            ? amount(entry.accruedDelta)
            : 0
        ),
        0,
      );
      const newAccrualDelta = currentRowExists
        ? 0
        : Math.max(0, calculation.accruedAmount - (previous?.accruedAmount ?? 0));
      return [{
        ...calculation,
        dueDate,
        previous,
        providerPenaltyOutstanding,
        // Local accrual remains projected until it is posted to Fineract.
        remainingOverdueCharges: localOutstanding + newAccrualDelta,
        unpostedOverdueCharges: unpostedOutstanding + newAccrualDelta,
        overdueChargeCollectionStatus: unpostedOutstanding + newAccrualDelta > 0
          ? 'PROJECTED'
          : installmentLedger.some((entry) => entry.collectionStatus === 'POSTED')
            ? 'POSTED'
            : installmentLedger.some((entry) => entry.collectionStatus === 'PAID')
              ? 'PAID'
              : 'NONE',
      }];
    });
    const active = installments.filter(
      (item) => item.remainingBase > 0 && item.overdueDays > 0,
    );
    const overdueDays = Math.max(0, ...active.map((item) => item.overdueDays));
    const tier = config.enabled
      ? config.tiers.find(
          (item) =>
            overdueDays >= item.minOverdueDays &&
            (item.maxOverdueDays === null || overdueDays <= item.maxOverdueDays),
        ) ?? null
      : null;
    const priorStatus = loan.repaymentStatus;
    const closed = ['REPAID', 'SETTLED'].includes(loan.status);
    const repaymentStatus: OverdueRepaymentStatus | null = closed
      ? null
      : !config.enabled
        ? priorStatus ?? null
        : priorStatus === 'DEFAULTED'
        ? 'DEFAULTED'
        : tier?.resultingStatus ?? null;
    return {
      config,
      installments,
      overdueDays,
      overdueTier: tier,
      repaymentStatus,
      remainingOverdueCharges: installments.reduce(
        (sum, item) => sum + item.remainingOverdueCharges,
        0,
      ),
      unpostedOverdueCharges: installments.reduce(
        (sum, item) => sum + item.unpostedOverdueCharges,
        0,
      ),
    };
  }

  async reconcile(loan: Loan, coreLoan: { repaymentSchedule?: { periods?: Period[] } }, asOf = new Date()) {
    const projection = await this.project(loan, coreLoan, asOf);
    if (['REPAID', 'SETTLED'].includes(loan.status)) return projection;
    const { config } = projection;
    const asOfDate = new Date(utcDay(asOf));
    const hasPostedOverdueCharge = await this.ledger.exists({
      loanId: loan.id,
      collectionStatus: { $in: ['PROJECTED', 'POSTING', 'POSTED', 'PAID'] },
    }).exec();
    const hasCurrentOverdue = projection.installments.some(
      (item) => item.overdueDays > 0 && item.remainingBase > 0,
    );
    const fineractCharges = hasCurrentOverdue || hasPostedOverdueCharge
      ? await this.fineract.listLoanCharges(loan.fineractLoanId!).catch((error) => {
          this.logger.warn(`Fineract loan charges unavailable for ${loan.id}: ${error instanceof Error ? error.message : String(error)}`);
          return [];
        })
      : [];
    for (const item of projection.installments) {
      if (item.overdueDays <= 0 || item.remainingBase <= 0) {
        await this.sendDueReminder(loan, item, asOfDate);
        continue;
      }
      const lastDate = item.previous?.asOfDate
        ? new Date(item.previous.asOfDate)
        : item.dueDate;
      const accruedDelta = Math.max(
        0,
        item.accruedAmount - (item.previous?.accruedAmount ?? 0),
      );
      const key = { loanId: loan.id, installmentNumber: item.installmentNumber, asOfDate };
      const checkpoint = await this.ledger.findOneAndUpdate(
        key,
        {
          $setOnInsert: {
            borrowerId: loan.borrowerId,
            startDate: lastDate,
            endDate: asOfDate,
            overdueDays: item.overdueDays,
            accrualDays: item.accrualDays,
            calculationBase: item.remainingBase,
            originalOverdueBase: item.originalOverdueBase,
            applicableRate: item.annualOverduePrincipalRate,
            lateInterestRate: item.annualLateInterestRate,
            overduePrincipalInterest: item.overduePrincipalInterest,
            lateInterestOnUnpaidInterest: item.lateInterestOnUnpaidInterest,
            overduePrincipalInterestExact: item.overduePrincipalInterestExact,
            lateInterestOnUnpaidInterestExact: item.lateInterestOnUnpaidInterestExact,
            accruedAmount: item.accruedAmount,
            accruedDelta,
            legalCap: item.legalCap,
            configuredCap: item.configuredCap,
            capped: item.capped,
            paidAmount: item.previous?.paidAmount ?? 0,
            outstandingAmount: item.remainingOverdueCharges,
            ruleVersion: config.tierRuleVersion,
            legalPolicyVersion: config.legalPolicyVersion,
            tierId: item.tier?.id ?? null,
            fineractExternalId: this.externalId(loan.id, item.installmentNumber, asOfDate),
          },
        },
        { upsert: true, returnDocument: 'after' },
      ).exec();
      if (!checkpoint) continue;
      await this.refreshPostedCharge(checkpoint, fineractCharges);
      await this.sendDueReminder(loan, item, asOfDate);
    }
    // Retry every uncollected daily accrual, including a charge projected
    // before a borrower made a payment that cleared the installment.
    const pendingCharges = await this.ledger
      .find({
        loanId: loan.id,
        collectionStatus: { $in: ['PROJECTED', 'POSTING'] },
        accruedDelta: { $gt: 0 },
      })
      .sort({ asOfDate: 1 })
      .lean()
      .exec();
    const hasUntrackedProviderPenalty = fineractCharges.some(
      (charge) =>
        charge.penalty &&
        !String(charge.externalId ?? '').startsWith(`overdue:${loan.id}:`) &&
        amount(charge.amountOutstanding) > 0,
    );
    const installmentByNumber = new Map(
      projection.installments.map((item) => [item.installmentNumber, item]),
    );
    for (const checkpoint of config.penaltyEnabled ? pendingCharges : []) {
      const installment = installmentByNumber.get(checkpoint.installmentNumber);
      if (!installment) continue;
      await this.refreshPostedCharge(checkpoint, fineractCharges);
      if (hasUntrackedProviderPenalty && checkpoint.collectionStatus === 'PROJECTED') {
        await this.ledger.updateOne(
          { id: checkpoint.id, collectionStatus: 'PROJECTED' },
          { $set: { collectionStatus: 'PROVIDER_MANAGED', outstandingAmount: 0 } },
        ).exec();
        checkpoint.collectionStatus = 'PROVIDER_MANAGED';
        checkpoint.outstandingAmount = 0;
        continue;
      }
      if (checkpoint.collectionStatus === 'PROJECTED' || checkpoint.collectionStatus === 'POSTING') {
        await this.postCharge(
          checkpoint,
          installment,
          config,
          fineractCharges,
          String(loan.fineractLoanId),
        );
      }
    }
    if (config.enabled && projection.overdueDays > 0) {
      for (const tier of config.tiers) {
        if (tier.minOverdueDays > projection.overdueDays) break;
        await this.scores.applyTierTransition({
          borrowerId: loan.borrowerId,
          loanId: loan.id,
          installmentId: projection.installments.find(
            (item) => item.overdueDays === projection.overdueDays,
          )?.installmentNumber.toString() ?? null,
          tierId: tier.id,
          delta: tier.creditScorePenalty,
          appliedAt: asOfDate,
          ruleVersion: config.tierRuleVersion,
        });
        await this.notifications.createOnce(
          `overdue-tier:${loan.id}:${tier.id}`,
          loan.borrowerId,
          tier.resultingStatus === 'DEFAULTED'
            ? 'Khoản vay chuyển sang thu hồi nợ'
            : 'Cập nhật mức quá hạn',
          tier.resultingStatus === 'DEFAULTED'
            ? 'Khoản vay đã chuyển sang trạng thái thu hồi nợ.'
            : `Khoản vay đã quá hạn ${tier.minOverdueDays} ngày và chuyển sang mức ${tier.resultingStatus}.`,
          'OVERDUE',
          { loanId: loan.id, tierId: tier.id, overdueDays: projection.overdueDays },
        );
      }
    }
    return projection;
  }

  private externalId(loanId: string, installmentNumber: number, asOfDate: Date) {
    return `overdue:${loanId}:${installmentNumber}:${asOfDate.toISOString().slice(0, 10)}`;
  }

  private async refreshPostedCharge(checkpoint: any, charges: any[]) {
    if (!checkpoint.fineractExternalId) return;
    const charge = charges.find(
      (item) => item.externalId === checkpoint.fineractExternalId,
    );
    if (!charge) return;
    const outstandingAmount = amount(charge.amountOutstanding);
    await this.ledger.updateOne(
      { id: checkpoint.id },
      {
        $set: {
          fineractChargeId: charge.id,
          postedAmount: amount(charge.amount),
          paidAmount: Math.max(0, amount(charge.amount) - outstandingAmount),
          outstandingAmount,
          collectionStatus: outstandingAmount > 0 ? 'POSTED' : 'PAID',
        },
      },
    ).exec();
    checkpoint.fineractChargeId = charge.id;
    checkpoint.postedAmount = amount(charge.amount);
    checkpoint.paidAmount = Math.max(0, amount(charge.amount) - outstandingAmount);
    checkpoint.outstandingAmount = outstandingAmount;
    checkpoint.collectionStatus = outstandingAmount > 0 ? 'POSTED' : 'PAID';
  }

  private async postCharge(
    checkpoint: any,
    item: any,
    config: OverdueConfiguration,
    charges: any[],
    fineractLoanId: string,
  ) {
    const chargeId = this.fineract.getOverdueChargeId();
    if (!chargeId) return;
    const hasUntrackedProviderPenalty = charges.some(
        (charge) =>
        charge.penalty &&
        !String(charge.externalId ?? '').startsWith(`overdue:${checkpoint.loanId}:`) &&
        amount(charge.amountOutstanding) > 0,
    );
    if (hasUntrackedProviderPenalty) {
      await this.ledger.updateOne(
        { id: checkpoint.id, collectionStatus: { $in: ['PROJECTED', 'POSTING'] } },
        { $set: { collectionStatus: 'PROVIDER_MANAGED', postingAt: null, outstandingAmount: 0 } },
      ).exec();
      checkpoint.collectionStatus = 'PROVIDER_MANAGED';
      checkpoint.outstandingAmount = 0;
      return;
    }
    const chargeDefinition = (await this.fineract.listCharges()).find(
      (charge) => String(charge.id) === chargeId,
    );
    // Some Fineract users can apply a configured office-scoped charge while
    // `/charges` omits that definition from their read scope. If a definition
    // is visible, enforce its metadata. Otherwise let Fineract validate the
    // explicitly configured ID when the loan charge is created.
    if (
      chargeDefinition &&
      (!chargeDefinition.penalty ||
        chargeDefinition.active === false ||
        (chargeDefinition.chargeAppliesTo &&
          !/^(?:Loan|chargeAppliesTo\.loan)$/i.test(
            chargeDefinition.chargeAppliesTo,
          )))
    ) return;

    const now = new Date();
    const claimed = await this.ledger.findOneAndUpdate(
      {
        id: checkpoint.id,
        $or: [
          { collectionStatus: 'PROJECTED' },
          { collectionStatus: 'POSTING', postingAt: { $lt: new Date(now.getTime() - 120_000) } },
        ],
      },
      { $set: { collectionStatus: 'POSTING', postingAt: now } },
      { returnDocument: 'after' },
    ).exec();
    if (!claimed) return;
    const externalId = checkpoint.fineractExternalId ??
      this.externalId(checkpoint.loanId, checkpoint.installmentNumber, checkpoint.asOfDate);
    try {
      let charge = charges.find((candidate) => candidate.externalId === externalId);
      if (!charge) {
        charge = await this.fineract.createLoanCharge(fineractLoanId, {
          chargeId,
          amount: checkpoint.accruedDelta,
          dueDate: this.formatFineractDate(item.dueDate),
          externalId,
        });
      }
      if (!charge.id || charge.externalId !== externalId) {
        throw new Error('Fineract did not confirm the overdue charge idempotency reference');
      }
      const outstandingAmount = amount(charge.amountOutstanding ?? charge.amount);
      await this.ledger.updateOne(
        { id: checkpoint.id, collectionStatus: 'POSTING' },
        {
          $set: {
            collectionStatus: outstandingAmount > 0 ? 'POSTED' : 'PAID',
            postingAt: null,
            fineractChargeId: charge.id,
            fineractExternalId: externalId,
            postedAmount: amount(charge.amount ?? checkpoint.accruedDelta),
            paidAmount: Math.max(0, amount(charge.amount ?? checkpoint.accruedDelta) - outstandingAmount),
            outstandingAmount,
            legalPolicyVersion: config.legalPolicyVersion,
          },
        },
      ).exec();
    } catch (error) {
      // Keep the accrued amount visible as projected. A retry first searches
      // Fineract by externalId, so a timeout after provider commit is safe.
      const recovered = await this.fineract.listLoanCharges(fineractLoanId)
        .catch(() => [] as FineractLoanCharge[]);
      const charge = recovered.find((candidate) => candidate.externalId === externalId);
      if (charge?.id) {
        const outstandingAmount = amount(charge.amountOutstanding ?? charge.amount);
        await this.ledger.updateOne(
          { id: checkpoint.id },
          { $set: {
            collectionStatus: outstandingAmount > 0 ? 'POSTED' : 'PAID',
            postingAt: null,
            fineractChargeId: charge.id,
            fineractExternalId: externalId,
            postedAmount: amount(charge.amount),
            paidAmount: Math.max(0, amount(charge.amount) - outstandingAmount),
            outstandingAmount,
          } },
        ).exec();
      } else {
        await this.ledger.updateOne(
          { id: checkpoint.id, collectionStatus: 'POSTING' },
          { $set: { collectionStatus: 'PROJECTED', postingAt: null } },
        ).exec();
        this.logger.warn(`Could not post overdue charge for loan ${checkpoint.loanId}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  private formatFineractDate(date: Date) {
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  }

  private async sendDueReminder(
    loan: Loan,
    item: { installmentNumber: number; dueDate: Date; remainingBase: number },
    asOfDate: Date,
  ) {
    if (item.remainingBase <= 0) return;
    const daysUntilDue = Math.floor(
      (utcDay(item.dueDate) - utcDay(asOfDate)) / DAY_MS,
    );
    const body = daysUntilDue === 3
      ? 'Kỳ thanh toán sẽ đến hạn sau 3 ngày.'
      : daysUntilDue === 1
        ? 'Kỳ thanh toán sẽ đến hạn vào ngày mai.'
        : daysUntilDue === 0
          ? 'Kỳ thanh toán đến hạn hôm nay.'
          : daysUntilDue === -1
            ? 'Kỳ thanh toán đã quá hạn 1 ngày.'
            : null;
    if (!body) return;
    await this.notifications.createOnce(
      `repayment-due:${loan.id}:${item.installmentNumber}:${daysUntilDue}`,
      loan.borrowerId,
      'Nhắc thanh toán khoản vay',
      body,
      'REPAYMENT',
      { loanId: loan.id, installmentNumber: item.installmentNumber },
    );
  }
}
