import { formatFineractDate } from './fineract-date';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { NotificationService } from '@modules/notification/notification.service';
import { OverdueCreditScoreService } from '@modules/credit-score/overdue-credit-score.service';
import type {
  OverdueConfiguration,
  OverdueRepaymentStatus,
} from '@modules/system-settings/overdue-policy.types';
import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';
import { OverduePolicyService } from '@modules/system-settings/overdue-policy.service';
import { FineractService } from '@modules/fineract/fineract.service';
import type { FineractLoanCharge } from '@integrations/integration.types';
import { calculateOverdueInstallment, utcDay } from './overdue-calculator';
import { OverdueLedger } from './schemas/overdue-ledger.schema';
import type { Loan } from './schemas/loan.schema';
import type { LoanOverdueType } from './schemas/loan.schema';

type Period = {
  period?: number;
  dueDate?: number[];
  principalDue?: number;
  interestDue?: number;
  principalPaid?: number;
  interestPaid?: number;
  penaltyChargesDue?: number;
  penaltyChargesPaid?: number;
  feeChargesDue?: number;
  feeChargesPaid?: number;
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

function isAccrualFieldBehind(value: unknown, expected: number): boolean {
  const numeric = Number(value ?? 0);
  return !Number.isFinite(numeric) || numeric + Number.EPSILON < expected;
}

function needsAccrualReconciliation(
  checkpoint: Partial<OverdueLedger>,
  calculation: ReturnType<typeof calculateOverdueInstallment>,
  expectedAccruedDelta: number,
): boolean {
  return (
    isAccrualFieldBehind(checkpoint.accruedAmount, calculation.accruedAmount) ||
    isAccrualFieldBehind(checkpoint.accruedDelta, expectedAccruedDelta) ||
    isAccrualFieldBehind(checkpoint.overdueDays, calculation.overdueDays) ||
    isAccrualFieldBehind(checkpoint.accrualDays, calculation.accrualDays) ||
    isAccrualFieldBehind(
      checkpoint.calculationBase,
      calculation.penaltyBaseAmount,
    ) ||
    isAccrualFieldBehind(
      checkpoint.overduePrincipalInterestExact,
      calculation.overduePrincipalInterestExact,
    ) ||
    isAccrualFieldBehind(
      checkpoint.lateInterestOnUnpaidInterestExact,
      calculation.lateInterestOnUnpaidInterestExact,
    )
  );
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
    const snapshot = loan.overduePolicySnapshot;
    if (snapshot?.tiers?.length) {
      // Older loan snapshots predate these switches and monotonic revisions.
      // Treat absent switches as enabled to preserve their existing behavior.
      const revisionFromVersion = /^overdue-v(\d+)$/.exec(
        snapshot.tierRuleVersion,
      )?.[1];
      const gracePeriodDays =
        Number.isSafeInteger(snapshot.gracePeriodDays) &&
        snapshot.gracePeriodDays >= 0
          ? snapshot.gracePeriodDays
          : DEFAULT_OVERDUE_CONFIGURATION.gracePeriodDays;
      const defaultedTierStart = snapshot.tiers.find(
        (tier) => tier.resultingStatus === 'DEFAULTED',
      )?.minOverdueDays;
      return {
        ...snapshot,
        revision:
          Number.isSafeInteger(snapshot.revision) && snapshot.revision > 0
            ? snapshot.revision
            : Number(revisionFromVersion) || 1,
        enabled:
          typeof snapshot.enabled === 'boolean' ? snapshot.enabled : true,
        penaltyEnabled:
          typeof snapshot.penaltyEnabled === 'boolean'
            ? snapshot.penaltyEnabled
            : true,
        tiers: snapshot.tiers.map((tier) => ({ ...tier })),
        gracePeriodDays,
        penaltyStartAfterDays: gracePeriodDays + 1,
        // Older snapshots may contain an independently edited threshold. Use
        // the DEFAULTED tier start and ignore that stale duplicate value.
        defaultAfterDays:
          Number.isSafeInteger(defaultedTierStart) &&
          Number(defaultedTierStart) > 1
            ? Number(defaultedTierStart)
            : DEFAULT_OVERDUE_CONFIGURATION.defaultAfterDays,
        penaltyBase:
          snapshot.penaltyBase === 'LOAN_PRINCIPAL_OUTSTANDING'
            ? 'LOAN_PRINCIPAL_OUTSTANDING'
            : 'INSTALLMENT_REMAINING',
        stopNormalInterestAtDefault:
          typeof snapshot.stopNormalInterestAtDefault === 'boolean'
            ? snapshot.stopNormalInterestAtDefault
            : DEFAULT_OVERDUE_CONFIGURATION.stopNormalInterestAtDefault,
        stopPenaltyAtDefault:
          typeof snapshot.stopPenaltyAtDefault === 'boolean'
            ? snapshot.stopPenaltyAtDefault
            : DEFAULT_OVERDUE_CONFIGURATION.stopPenaltyAtDefault,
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

  /**
   * Return the first calendar day on which an unpaid installment reaches the
   * DEFAULTED tier.  The transition date is derived from the provider due
   * date and the loan's immutable policy snapshot, rather than from the time
   * a sync job happens to observe the loan.
   */
  async defaultTransitionDate(
    loan: Loan,
    coreLoan: { repaymentSchedule?: { periods?: Period[] } },
    asOf = new Date(),
  ): Promise<Date | null> {
    const config = await this.configurationForLoan(loan);
    if (!config.enabled) return null;
    const defaultAfterDays = Number.isSafeInteger(config.defaultAfterDays)
      ? config.defaultAfterDays
      : DEFAULT_OVERDUE_CONFIGURATION.defaultAfterDays;
    const asOfDay = utcDay(asOf);
    const candidates = (coreLoan.repaymentSchedule?.periods ?? [])
      .filter((period) => Number(period.period) > 0)
      .flatMap((period) => {
        const dueDate = dateFromCore(period.dueDate);
        if (!dueDate) return [];
        const remainingBase =
          Math.max(
            0,
            amount(period.principalDue) - amount(period.principalPaid),
          ) +
          Math.max(0, amount(period.interestDue) - amount(period.interestPaid));
        if (remainingBase <= 0) return [];
        const transitionDate = new Date(
          utcDay(dueDate) +
            (config.gracePeriodDays + defaultAfterDays) * DAY_MS,
        );
        return transitionDate.getTime() <= asOfDay ? [transitionDate] : [];
      })
      .sort((left, right) => left.getTime() - right.getTime());
    return candidates[0] ?? null;
  }

  async project(
    loan: Loan,
    coreLoan: {
      summary?: { principalOutstanding?: number };
      repaymentSchedule?: { periods?: Period[] };
    },
    asOf = new Date(),
  ) {
    const config = await this.configurationForLoan(loan);
    const periods = (coreLoan.repaymentSchedule?.periods ?? []).filter(
      (period) => Number(period.period) > 0,
    );
    const ledgerRows = await this.ledger
      .find({ loanId: loan.id })
      .sort({ asOfDate: -1 })
      .lean()
      .exec();
    const checkpoints = new Map<number, OverdueLedger>();
    const currentCheckpoints = new Map<number, OverdueLedger>();
    const asOfDay = utcDay(asOf);
    for (const entry of ledgerRows) {
      const entryDay = utcDay(new Date(entry.asOfDate));
      if (entryDay === asOfDay) {
        if (!currentCheckpoints.has(entry.installmentNumber)) {
          currentCheckpoints.set(entry.installmentNumber, entry);
        }
        continue;
      }
      // A checkpoint written for the day being projected is the row to
      // reconcile, not the previous cumulative input. Using it as `previous`
      // makes intervalDays zero forever when that row was written with stale
      // values. Only an earlier checkpoint can be the calculation baseline.
      if (entryDay < asOfDay && !checkpoints.has(entry.installmentNumber)) {
        checkpoints.set(entry.installmentNumber, entry);
      }
    }
    const annualRate = Number(loan.annualInterestRate?.toString() ?? 0);
    const absolutePenaltyStartDay = config.gracePeriodDays + 1;
    const penaltyStartAfterGraceDays = Math.max(
      1,
      absolutePenaltyStartDay - config.gracePeriodDays,
    );
    const defaultAfterDays = Number.isSafeInteger(config.defaultAfterDays)
      ? config.defaultAfterDays
      : DEFAULT_OVERDUE_CONFIGURATION.defaultAfterDays;
    const actualPrincipalOutstanding = amount(
      coreLoan.summary?.principalOutstanding ?? loan.outstandingPrincipal,
    );
    const overduePrincipalRemainingTotal = periods.reduce((total, period) => {
      const dueDate = dateFromCore(period.dueDate);
      if (!dueDate || utcDay(asOf) <= utcDay(dueDate)) return total;
      return (
        total +
        Math.max(0, amount(period.principalDue) - amount(period.principalPaid))
      );
    }, 0);
    const defaultThresholdReached =
      config.enabled &&
      periods.some((period) => {
        const dueDate = dateFromCore(period.dueDate);
        if (!dueDate) return false;
        const overdueDays = Math.max(
          0,
          Math.floor((asOfDay - utcDay(dueDate)) / DAY_MS) -
            config.gracePeriodDays,
        );
        const remainingBase =
          Math.max(
            0,
            amount(period.principalDue) - amount(period.principalPaid),
          ) +
          Math.max(0, amount(period.interestDue) - amount(period.interestPaid));
        return overdueDays >= defaultAfterDays && remainingBase > 0;
      });
    // The first observation at DPD 91 must still calculate the freeze from
    // the last day at DPD 90. Without this pre-default view, the calculator
    // sees `defaulted=true` with no prior ledger checkpoint and returns zero,
    // erasing the obligations that were earned before the transition.
    const defaultTransitionCandidates = periods
      .filter((period) => {
        const dueDate = dateFromCore(period.dueDate);
        if (!dueDate) return false;
        return (
          Math.max(
            0,
            amount(period.principalDue) - amount(period.principalPaid),
          ) +
            Math.max(
              0,
              amount(period.interestDue) - amount(period.interestPaid),
            ) >
          0
        );
      })
      .map((period) => {
        const dueDate = dateFromCore(period.dueDate)!;
        return new Date(
          utcDay(dueDate) +
            (config.gracePeriodDays + defaultAfterDays) * DAY_MS,
        );
      })
      .filter((candidate) => candidate.getTime() <= asOfDay)
      .sort((left, right) => left.getTime() - right.getTime());
    const defaultTransitionDate = defaultTransitionCandidates[0] ?? null;
    const firstDefaultObservation = Boolean(
      defaultThresholdReached && !loan.defaultDebtSnapshot,
    );
    const calculationAsOf =
      firstDefaultObservation && defaultTransitionDate
        ? new Date(defaultTransitionDate.getTime() - DAY_MS)
        : asOf;
    const calculationAsOfDay = utcDay(calculationAsOf);
    // On the first synchronization that reaches the DEFAULTED tier, do not
    // accrue another penalty interval when policy says to stop at default.
    const defaulted = Boolean(
      loan.defaultedAt ||
      loan.repaymentStatus === 'DEFAULTED' ||
      defaultThresholdReached,
    );
    const calculationDefaulted = defaulted && !firstDefaultObservation;
    const installments = periods.flatMap((period) => {
      const dueDate = dateFromCore(period.dueDate);
      if (!dueDate) return [];
      const installmentNumber = Number(period.period);
      const previous = checkpoints.get(installmentNumber);
      const current = currentCheckpoints.get(installmentNumber);
      const principalRemainingForAllocation = Math.max(
        0,
        amount(period.principalDue) - amount(period.principalPaid),
      );
      const allocatedLoanPrincipalOutstanding =
        overduePrincipalRemainingTotal > 0
          ? (actualPrincipalOutstanding * principalRemainingForAllocation) /
            overduePrincipalRemainingTotal
          : actualPrincipalOutstanding;
      const policyEffectiveAt = loan.overdueAccrualEffectiveAt ?? asOf;
      const chargeStart =
        utcDay(policyEffectiveAt) > utcDay(dueDate)
          ? policyEffectiveAt
          : dueDate;
      const rawAccrualDays = Math.max(
        0,
        Math.floor((calculationAsOfDay - utcDay(chargeStart)) / DAY_MS) -
          config.gracePeriodDays,
      );
      const accrualDays = Math.max(
        0,
        rawAccrualDays - penaltyStartAfterGraceDays + 1,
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
          previouslyAccruedPrincipalInterest:
            previous?.overduePrincipalInterest ?? 0,
          previouslyAccruedLateInterest:
            previous?.lateInterestOnUnpaidInterest ?? 0,
          previouslyAccruedPrincipalInterestExact:
            previous?.overduePrincipalInterestExact ??
            previous?.overduePrincipalInterest ??
            0,
          previouslyAccruedLateInterestExact:
            previous?.lateInterestOnUnpaidInterestExact ??
            previous?.lateInterestOnUnpaidInterest ??
            0,
          accrualDays,
          previouslyAccrualDays: previous?.accrualDays ?? 0,
          originalOverdueBase: previous?.originalOverdueBase,
          // A loan-level base is allocated across overdue installments so the
          // same principal is never charged once per installment.
          loanPrincipalOutstanding: allocatedLoanPrincipalOutstanding,
          defaulted: calculationDefaulted,
        },
        annualRate,
        config,
        calculationAsOf,
      );
      const currentOverdueDays = Math.max(
        0,
        Math.floor((asOfDay - utcDay(dueDate)) / DAY_MS) -
          config.gracePeriodDays,
      );
      const remainingBase =
        Math.max(
          0,
          amount(period.principalDue) - amount(period.principalPaid),
        ) +
        Math.max(0, amount(period.interestDue) - amount(period.interestPaid));
      const currentTier =
        config.enabled && remainingBase > 0
          ? (config.tiers.find(
              (candidate) =>
                currentOverdueDays >= candidate.minOverdueDays &&
                (candidate.maxOverdueDays === null ||
                  currentOverdueDays <= candidate.maxOverdueDays),
            ) ?? null)
          : null;
      const providerPenaltyOutstanding = Math.max(
        0,
        amount(period.penaltyChargesDue) - amount(period.penaltyChargesPaid),
      );
      const installmentLedger = ledgerRows.filter(
        (entry) => entry.installmentNumber === installmentNumber,
      );
      const expectedAccruedDelta = Math.max(
        0,
        calculation.accruedAmount - (previous?.accruedAmount ?? 0),
      );
      const currentNeedsReconciliation = current
        ? needsAccrualReconciliation(current, calculation, expectedAccruedDelta)
        : false;
      const localOutstanding = installmentLedger.reduce((sum, entry) => {
        const isCurrentCheckpoint =
          current &&
          (entry === current || (entry.id && entry.id === current.id));
        if (isCurrentCheckpoint && currentNeedsReconciliation) return sum;
        if (
          entry.collectionStatus === 'POSTED' ||
          entry.collectionStatus === 'PAID'
        ) {
          return sum + amount(entry.outstandingAmount);
        }
        if (
          entry.collectionStatus === 'PROJECTED' ||
          entry.collectionStatus === 'NOT_READY' ||
          entry.collectionStatus === 'POSTING'
        ) {
          return sum + amount(entry.accruedDelta);
        }
        return sum;
      }, 0);
      const unpostedOutstanding = installmentLedger.reduce((sum, entry) => {
        const isCurrentCheckpoint =
          current &&
          (entry === current || (entry.id && entry.id === current.id));
        if (isCurrentCheckpoint && currentNeedsReconciliation) return sum;
        return (
          sum +
          (entry.collectionStatus === 'PROJECTED' ||
          entry.collectionStatus === 'NOT_READY' ||
          entry.collectionStatus === 'POSTING'
            ? amount(entry.accruedDelta)
            : 0)
        );
      }, 0);
      // A valid same-day checkpoint contributes no new delta on rerun. A stale
      // same-day row (including the historical zero checkpoint) contributes
      // the interval delta so reconcile() can repair it exactly once.
      const newAccrualDelta =
        current && !currentNeedsReconciliation ? 0 : expectedAccruedDelta;
      return [
        {
          ...calculation,
          overdueDays: currentOverdueDays,
          tier: currentTier,
          dueDate,
          previous,
          current,
          providerPenaltyOutstanding,
          // Local accrual remains projected until it is posted to Fineract.
          remainingOverdueCharges: localOutstanding + newAccrualDelta,
          unpostedOverdueCharges: unpostedOutstanding + newAccrualDelta,
          overdueChargeCollectionStatus:
            unpostedOutstanding + newAccrualDelta > 0
              ? current?.collectionStatus === 'NOT_READY'
                ? 'NOT_READY'
                : 'PROJECTED'
              : installmentLedger.some(
                    (entry) => entry.collectionStatus === 'POSTED',
                  )
                ? 'POSTED'
                : installmentLedger.some(
                      (entry) => entry.collectionStatus === 'PAID',
                    )
                  ? 'PAID'
                  : 'NONE',
        },
      ];
    });
    const active = installments.filter(
      (item) => item.remainingBase > 0 && item.overdueDays > 0,
    );
    const overdueDays = Math.max(0, ...active.map((item) => item.overdueDays));
    const configuredTier = config.enabled
      ? (config.tiers.find(
          (item) =>
            overdueDays >= item.minOverdueDays &&
            (item.maxOverdueDays === null ||
              overdueDays <= item.maxOverdueDays),
        ) ?? null)
      : null;
    // A legacy/custom tier may label the tail DEFAULTED earlier than the
    // explicit business threshold. Keep the risk tier observable, but do not
    // transition the loan or emit a DEFAULTED semantic before defaultAfterDays.
    const tier =
      configuredTier?.resultingStatus === 'DEFAULTED' &&
      overdueDays < defaultAfterDays
        ? {
            ...configuredTier,
            resultingStatus: 'CRITICAL' as const,
            allowNewLoan: true,
          }
        : configuredTier;
    const priorStatus = loan.repaymentStatus;
    const closed = loan.status === 'COMPLETED';
    const defaultedByPolicy =
      config.enabled && overdueDays >= defaultAfterDays && active.length > 0;
    const repaymentStatus: OverdueRepaymentStatus | null = closed
      ? null
      : !config.enabled
        ? (priorStatus ?? null)
        : priorStatus === 'DEFAULTED' || defaulted || defaultedByPolicy
          ? 'DEFAULTED'
          : (tier?.resultingStatus ?? null);
    const hasFutureUnpaidInstallment = periods.some((period) => {
      const dueDate = dateFromCore(period.dueDate);
      return Boolean(
        dueDate &&
        utcDay(dueDate) > asOfDay &&
        amount(period.principalDue) +
          amount(period.interestDue) -
          amount(period.principalPaid) -
          amount(period.interestPaid) >
          0,
      );
    });
    const overdueType: LoanOverdueType | null =
      repaymentStatus === 'DEFAULTED'
        ? 'DEFAULTED'
        : active.length === 0
          ? null
          : hasFutureUnpaidInstallment
            ? 'INSTALLMENT_OVERDUE'
            : 'LOAN_MATURITY_OVERDUE';
    return {
      config,
      installments,
      actualPrincipalOutstanding,
      overdueDays,
      overdueTier: tier,
      repaymentStatus,
      overdueType,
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

  async reconcile(
    loan: Loan,
    coreLoan: { repaymentSchedule?: { periods?: Period[] } },
    asOf = new Date(),
  ) {
    const projection = await this.project(loan, coreLoan, asOf);
    if (loan.status === 'COMPLETED') return projection;
    const { config } = projection;
    const defaultAfterDays = Number.isSafeInteger(config.defaultAfterDays)
      ? config.defaultAfterDays
      : DEFAULT_OVERDUE_CONFIGURATION.defaultAfterDays;
    const asOfDate = new Date(utcDay(asOf));
    const hasPostedOverdueCharge = await this.ledger
      .exists({
        loanId: loan.id,
        collectionStatus: {
          $in: ['PROJECTED', 'NOT_READY', 'POSTING', 'POSTED', 'PAID'],
        },
      })
      .exec();
    const hasCurrentOverdue = projection.installments.some(
      (item) => item.overdueDays > 0 && item.remainingBase > 0,
    );
    const fineractCharges =
      hasCurrentOverdue || hasPostedOverdueCharge
        ? await this.fineract
            .listLoanCharges(loan.fineractLoanId!)
            .catch(() => {
              this.logger.warn(
                'Fineract loan charges unavailable for [redacted]: [redacted]',
              );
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
      const currentNeedsRepair = Boolean(
        item.current &&
        (amount(item.current.accruedAmount) < amount(item.accruedAmount) ||
          amount(item.current.accruedDelta) < accruedDelta ||
          amount(item.current.accrualDays) < amount(item.accrualDays)),
      );
      const key = {
        loanId: loan.id,
        installmentNumber: item.installmentNumber,
        asOfDate,
      };
      const setFields: Record<string, unknown> = {
        endDate: asOfDate,
        overdueDays: item.overdueDays,
        accrualDays: item.accrualDays,
        calculationBase: item.penaltyBaseAmount,
        originalOverdueBase: item.originalOverdueBase,
        applicableRate: item.annualOverduePrincipalRate,
        lateInterestRate: item.annualLateInterestRate,
        overduePrincipalInterest: item.overduePrincipalInterest,
        lateInterestOnUnpaidInterest: item.lateInterestOnUnpaidInterest,
        overduePrincipalInterestExact: item.overduePrincipalInterestExact,
        lateInterestOnUnpaidInterestExact:
          item.lateInterestOnUnpaidInterestExact,
        accruedAmount: item.accruedAmount,
        accruedDelta,
        legalCap: item.legalCap,
        configuredCap: item.configuredCap,
        capped: item.capped,
        ruleVersion: config.tierRuleVersion,
        legalPolicyVersion: config.legalPolicyVersion,
        tierId: item.tier?.id ?? null,
        fineractExternalId: this.externalId(
          loan.id,
          String(loan.fineractLoanId),
          item.installmentNumber,
          asOfDate,
        ),
        ...(currentNeedsRepair &&
        ['POSTED', 'PAID'].includes(String(item.current?.collectionStatus))
          ? {
              collectionStatus: 'PROJECTED',
              postingAt: null,
              fineractChargeId: null,
              postedAmount: 0,
            }
          : {}),
      };
      // Do not overwrite provider-confirmed balances. For a new or still
      // projected checkpoint, however, refresh the local outstanding amount so
      // a repaired stale row is visible and can be posted.
      if (
        !item.current ||
        currentNeedsRepair ||
        item.current.collectionStatus === 'PROJECTED' ||
        item.current.collectionStatus === 'NOT_READY' ||
        item.current.collectionStatus === 'POSTING'
      ) {
        setFields.outstandingAmount = item.remainingOverdueCharges;
      }
      const checkpoint = await this.ledger
        .findOneAndUpdate(
          key,
          {
            $set: setFields,
            $setOnInsert: {
              borrowerId: loan.borrowerId,
              startDate: lastDate,
              paidAmount: item.previous?.paidAmount ?? 0,
            },
          },
          { upsert: true, returnDocument: 'after' },
        )
        .exec();
      if (!checkpoint) continue;
      await this.refreshPostedCharge(checkpoint, fineractCharges);
      await this.verifyPostedChargeAssociation(checkpoint, item, coreLoan);
      await this.sendDueReminder(loan, item, asOfDate);
    }
    // Retry every uncollected daily accrual, including a charge projected
    // before a borrower made a payment that cleared the installment.
    const pendingCharges = await this.ledger
      .find({
        loanId: loan.id,
        collectionStatus: { $in: ['PROJECTED', 'NOT_READY', 'POSTING'] },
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
      // A provider charge with the same idempotency key but a different
      // amount must be investigated/reconciled before another POST attempt.
      if (
        checkpoint.collectionStatus === 'NOT_READY' &&
        String(checkpoint.reconciliationError ?? '').includes('amount mismatch')
      )
        continue;
      if (
        hasUntrackedProviderPenalty &&
        (checkpoint.collectionStatus === 'PROJECTED' ||
          checkpoint.collectionStatus === 'NOT_READY')
      ) {
        await this.ledger
          .updateOne(
            {
              id: checkpoint.id,
              collectionStatus: { $in: ['PROJECTED', 'NOT_READY'] },
            },
            {
              $set: {
                collectionStatus: 'PROVIDER_MANAGED',
                outstandingAmount: 0,
                reconciliationError: null,
              },
            },
          )
          .exec();
        checkpoint.collectionStatus = 'PROVIDER_MANAGED';
        checkpoint.outstandingAmount = 0;
        continue;
      }
      if (
        checkpoint.collectionStatus === 'PROJECTED' ||
        checkpoint.collectionStatus === 'NOT_READY' ||
        checkpoint.collectionStatus === 'POSTING'
      ) {
        await this.postCharge(
          checkpoint,
          installment,
          config,
          fineractCharges,
          String(loan.fineractLoanId),
          coreLoan,
        );
      }
    }
    if (config.enabled && projection.overdueDays > 0) {
      for (const tier of config.tiers) {
        if (tier.minOverdueDays > projection.overdueDays) break;
        if (
          tier.resultingStatus === 'DEFAULTED' &&
          projection.overdueDays < defaultAfterDays
        )
          continue;
        await this.scores.applyTierTransition({
          borrowerId: loan.borrowerId,
          loanId: loan.id,
          installmentId:
            projection.installments
              .find((item) => item.overdueDays === projection.overdueDays)
              ?.installmentNumber.toString() ?? null,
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
          {
            loanId: loan.id,
            tierId: tier.id,
            overdueDays: projection.overdueDays,
          },
        );
      }
    }
    return projection;
  }

  private externalId(
    loanId: string,
    fineractLoanId: string,
    installmentNumber: number,
    asOfDate: Date,
  ) {
    // Provider external IDs are global, while demo reseeds intentionally
    // create a new provider loan generation for the same public Mongo loan ID.
    return `overdue:${loanId}:${fineractLoanId}:${installmentNumber}:${asOfDate.toISOString().slice(0, 10)}`;
  }

  private async refreshPostedCharge(checkpoint: any, charges: any[]) {
    if (!checkpoint.fineractExternalId) return;
    const charge = charges.find(
      (item) => item.externalId === checkpoint.fineractExternalId,
    );
    if (!charge) return;
    const expectedAmount = amount(checkpoint.accruedDelta);
    const actualAmount = Number(charge.amount);
    if (
      !Number.isFinite(actualAmount) ||
      amount(actualAmount) !== expectedAmount
    ) {
      const reconciliationError = `Fineract overdue charge amount mismatch: expected ${expectedAmount}, received ${Number.isFinite(actualAmount) ? amount(actualAmount) : 'unknown'}`;
      await this.ledger
        .updateOne(
          { id: checkpoint.id },
          {
            $set: {
              collectionStatus: 'NOT_READY',
              postingAt: null,
              fineractChargeId: charge.id ?? null,
              postedAmount: Number.isFinite(actualAmount)
                ? amount(actualAmount)
                : 0,
              outstandingAmount: expectedAmount,
              reconciliationError,
            },
          },
        )
        .exec();
      checkpoint.collectionStatus = 'NOT_READY';
      checkpoint.postingAt = null;
      checkpoint.fineractChargeId = charge.id ?? null;
      checkpoint.postedAmount = Number.isFinite(actualAmount)
        ? amount(actualAmount)
        : 0;
      checkpoint.outstandingAmount = expectedAmount;
      checkpoint.reconciliationError = reconciliationError;
      return;
    }
    const outstandingAmount = amount(charge.amountOutstanding ?? charge.amount);
    await this.ledger
      .updateOne(
        { id: checkpoint.id },
        {
          $set: {
            fineractChargeId: charge.id,
            postedAmount: amount(charge.amount),
            paidAmount: Math.max(0, amount(charge.amount) - outstandingAmount),
            outstandingAmount,
            collectionStatus: outstandingAmount > 0 ? 'POSTED' : 'PAID',
            reconciliationError: null,
          },
        },
      )
      .exec();
    checkpoint.fineractChargeId = charge.id;
    checkpoint.postedAmount = amount(charge.amount);
    checkpoint.paidAmount = Math.max(
      0,
      amount(charge.amount) - outstandingAmount,
    );
    checkpoint.outstandingAmount = outstandingAmount;
    checkpoint.collectionStatus = outstandingAmount > 0 ? 'POSTED' : 'PAID';
    checkpoint.reconciliationError = null;
  }

  private async verifyPostedChargeAssociation(
    checkpoint: any,
    _item: any,
    coreLoan: { repaymentSchedule?: { periods?: Period[] } },
  ) {
    if (!['POSTED', 'PAID'].includes(String(checkpoint.collectionStatus)))
      return;
    const providerPeriod = (coreLoan.repaymentSchedule?.periods ?? []).find(
      (period) =>
        Number(period.period) === Number(checkpoint.installmentNumber),
    );
    // Lightweight test adapters may omit provider penalty fields. A real
    // Fineract repayment period includes penaltyChargesDue, so only enforce
    // the association when the provider actually exposes that authority.
    if (!providerPeriod || providerPeriod.penaltyChargesDue == null) return;
    const expectedAmount = amount(checkpoint.accruedDelta);
    if (amount(providerPeriod.penaltyChargesDue) >= expectedAmount) return;
    const reconciliationError =
      `Fineract penalty installment mismatch: expected installment ${checkpoint.installmentNumber}, ` +
      `provider charge is not present on that repayment period`;
    await this.ledger
      .updateOne(
        { id: checkpoint.id },
        {
          $set: {
            collectionStatus: 'NOT_READY',
            postingAt: null,
            outstandingAmount: expectedAmount,
            reconciliationError,
          },
        },
      )
      .exec();
    checkpoint.collectionStatus = 'NOT_READY';
    checkpoint.postingAt = null;
    checkpoint.outstandingAmount = expectedAmount;
    checkpoint.reconciliationError = reconciliationError;
    this.logger.warn(
      'Overdue penalty is NOT_READY for loan [redacted]: [redacted]',
    );
  }

  private async postCharge(
    checkpoint: any,
    item: any,
    config: OverdueConfiguration,
    charges: any[],
    fineractLoanId: string,
    beforeLoan: any,
  ) {
    const chargeId = this.fineract.getOverdueChargeId();
    if (!chargeId) {
      const reconciliationError =
        'FINERACT_OVERDUE_CHARGE_ID is not configured; configure an active VND Loan penalty charge before posting overdue penalties';
      await this.ledger
        .updateOne(
          {
            id: checkpoint.id,
            collectionStatus: { $in: ['PROJECTED', 'NOT_READY', 'POSTING'] },
          },
          {
            $set: {
              collectionStatus: 'NOT_READY',
              postingAt: null,
              outstandingAmount: amount(checkpoint.accruedDelta),
              reconciliationError,
            },
          },
        )
        .exec();
      checkpoint.collectionStatus = 'NOT_READY';
      checkpoint.postingAt = null;
      checkpoint.outstandingAmount = amount(checkpoint.accruedDelta);
      checkpoint.reconciliationError = reconciliationError;
      this.logger.warn(
        'Overdue penalty is NOT_READY for loan [redacted]: [redacted]',
      );
      return;
    }
    const hasUntrackedProviderPenalty = charges.some(
      (charge) =>
        charge.penalty &&
        !String(charge.externalId ?? '').startsWith(
          `overdue:${checkpoint.loanId}:`,
        ) &&
        amount(charge.amountOutstanding) > 0,
    );
    if (hasUntrackedProviderPenalty) {
      await this.ledger
        .updateOne(
          {
            id: checkpoint.id,
            collectionStatus: { $in: ['PROJECTED', 'NOT_READY', 'POSTING'] },
          },
          {
            $set: {
              collectionStatus: 'PROVIDER_MANAGED',
              postingAt: null,
              outstandingAmount: 0,
              reconciliationError: null,
            },
          },
        )
        .exec();
      checkpoint.collectionStatus = 'PROVIDER_MANAGED';
      checkpoint.outstandingAmount = 0;
      return;
    }
    let chargeDefinitions: any[] = [];
    try {
      chargeDefinitions = (await this.fineract.listCharges()) ?? [];
    } catch {
      // A configured charge ID remains usable when the Fineract role can post
      // loan charges but does not have global `/charges` read permission.
      this.logger.warn(
        'Fineract charge definitions unavailable for [redacted]: [redacted]',
      );
    }
    const chargeDefinition = chargeDefinitions.find(
      (charge) => String(charge.id) === String(chargeId),
    );
    // Some Fineract users can apply a configured office-scoped charge while
    // `/charges` omits that definition from their read scope. If a definition
    // is visible, enforce its metadata. Otherwise let Fineract validate the
    // explicitly configured ID when the loan charge is created.
    if (
      chargeDefinition &&
      (!chargeDefinition.penalty ||
        chargeDefinition.active === false ||
        (chargeDefinition.currencyCode &&
          !/^VND$/i.test(String(chargeDefinition.currencyCode))) ||
        (chargeDefinition.chargeAppliesTo &&
          !/^(?:Loan|chargeAppliesTo\.loan)$/i.test(
            chargeDefinition.chargeAppliesTo,
          )))
    ) {
      const reconciliationError = `Configured Fineract overdue charge ${chargeId} is not an active VND Loan penalty charge`;
      await this.ledger
        .updateOne(
          {
            id: checkpoint.id,
            collectionStatus: { $in: ['PROJECTED', 'NOT_READY', 'POSTING'] },
          },
          {
            $set: {
              collectionStatus: 'NOT_READY',
              postingAt: null,
              reconciliationError,
            },
          },
        )
        .exec();
      checkpoint.collectionStatus = 'NOT_READY';
      checkpoint.postingAt = null;
      checkpoint.reconciliationError = reconciliationError;
      return;
    }

    const now = new Date();
    const claimed = await this.ledger
      .findOneAndUpdate(
        {
          id: checkpoint.id,
          $or: [
            { collectionStatus: 'PROJECTED' },
            { collectionStatus: 'NOT_READY' },
            {
              collectionStatus: 'POSTING',
              postingAt: { $lt: new Date(now.getTime() - 120_000) },
            },
          ],
        },
        { $set: { collectionStatus: 'POSTING', postingAt: now } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) return;
    const externalId =
      checkpoint.fineractExternalId ??
      this.externalId(
        checkpoint.loanId,
        fineractLoanId,
        checkpoint.installmentNumber,
        checkpoint.asOfDate,
      );
    try {
      let charge = charges.find(
        (candidate) => candidate.externalId === externalId,
      );
      if (!charge) {
        charge = await this.fineract.createLoanCharge(fineractLoanId, {
          chargeId,
          amount: checkpoint.accruedDelta,
          dueDate: formatFineractDate(item.dueDate, 'UTC'),
          externalId,
          expectedInstallmentNumber: checkpoint.installmentNumber,
        });
      }
      if (!charge.id || charge.externalId !== externalId) {
        throw new Error(
          'Fineract did not confirm the overdue charge idempotency reference',
        );
      }
      const expectedAmount = amount(checkpoint.accruedDelta);
      const actualAmount = Number(charge.amount);
      if (
        !Number.isFinite(actualAmount) ||
        amount(actualAmount) !== expectedAmount
      ) {
        throw new Error(
          `Fineract overdue charge amount mismatch: expected ${expectedAmount}, received ${Number.isFinite(actualAmount) ? amount(actualAmount) : 'unknown'}`,
        );
      }
      const providerLoan =
        typeof (this.fineract as any).getLoan === 'function'
          ? await (this.fineract as any)
              .getLoan(fineractLoanId)
              .catch(() => null)
          : null;
      if (providerLoan?.repaymentSchedule?.periods) {
        const expectedPeriod = (
          providerLoan.repaymentSchedule.periods as any[]
        ).find(
          (period) =>
            Number(period.period) === Number(checkpoint.installmentNumber),
        );
        const beforePeriod = (
          beforeLoan?.repaymentSchedule?.periods ?? []
        ).find(
          (period: any) =>
            Number(period.period) === Number(checkpoint.installmentNumber),
        );
        const providerPenaltyDelta = Math.max(
          0,
          amount(expectedPeriod?.penaltyChargesDue) -
            amount(beforePeriod?.penaltyChargesDue),
        );
        const providerPenaltyPresentOnExpectedPeriod =
          amount(expectedPeriod?.penaltyChargesDue) >= expectedAmount;
        if (
          providerPenaltyDelta < expectedAmount &&
          !providerPenaltyPresentOnExpectedPeriod
        ) {
          const reconciliationError =
            `Fineract penalty installment mismatch: expected installment ${checkpoint.installmentNumber}, ` +
            `provider did not attach ${expectedAmount} VND to that repayment period`;
          await this.ledger
            .updateOne(
              { id: checkpoint.id, collectionStatus: 'POSTING' },
              {
                $set: {
                  collectionStatus: 'NOT_READY',
                  postingAt: null,
                  outstandingAmount: expectedAmount,
                  reconciliationError,
                },
              },
            )
            .exec();
          checkpoint.collectionStatus = 'NOT_READY';
          checkpoint.postingAt = null;
          checkpoint.outstandingAmount = expectedAmount;
          checkpoint.reconciliationError = reconciliationError;
          this.logger.warn(
            'Overdue penalty is NOT_READY for loan [redacted]: [redacted]',
          );
          return;
        }
      }
      const outstandingAmount = amount(
        charge.amountOutstanding ?? charge.amount,
      );
      await this.ledger
        .updateOne(
          { id: checkpoint.id, collectionStatus: 'POSTING' },
          {
            $set: {
              collectionStatus: outstandingAmount > 0 ? 'POSTED' : 'PAID',
              postingAt: null,
              fineractChargeId: charge.id,
              fineractExternalId: externalId,
              postedAmount: amount(charge.amount ?? checkpoint.accruedDelta),
              paidAmount: Math.max(
                0,
                amount(charge.amount ?? checkpoint.accruedDelta) -
                  outstandingAmount,
              ),
              outstandingAmount,
              legalPolicyVersion: config.legalPolicyVersion,
              reconciliationError: null,
            },
          },
        )
        .exec();
    } catch (error) {
      // Keep the accrued amount visible as projected. A retry first searches
      // Fineract by externalId, so a timeout after provider commit is safe.
      const recovered = await this.fineract
        .listLoanCharges(fineractLoanId)
        .catch(() => [] as FineractLoanCharge[]);
      const charge = recovered.find(
        (candidate) => candidate.externalId === externalId,
      );
      const expectedAmount = amount(checkpoint.accruedDelta);
      const recoveredAmount = charge ? Number(charge.amount) : NaN;
      if (
        charge?.id &&
        Number.isFinite(recoveredAmount) &&
        amount(recoveredAmount) === expectedAmount
      ) {
        const outstandingAmount = amount(
          charge.amountOutstanding ?? charge.amount,
        );
        await this.ledger
          .updateOne(
            { id: checkpoint.id },
            {
              $set: {
                collectionStatus: outstandingAmount > 0 ? 'POSTED' : 'PAID',
                postingAt: null,
                fineractChargeId: charge.id,
                fineractExternalId: externalId,
                postedAmount: amount(charge.amount),
                paidAmount: Math.max(
                  0,
                  amount(charge.amount) - outstandingAmount,
                ),
                outstandingAmount,
                reconciliationError: null,
              },
            },
          )
          .exec();
      } else if (charge?.id) {
        const reconciliationError = `Fineract overdue charge amount mismatch: expected ${expectedAmount}, received ${Number.isFinite(recoveredAmount) ? amount(recoveredAmount) : 'unknown'}`;
        await this.ledger
          .updateOne(
            { id: checkpoint.id },
            {
              $set: {
                collectionStatus: 'NOT_READY',
                postingAt: null,
                fineractChargeId: charge.id,
                postedAmount: Number.isFinite(recoveredAmount)
                  ? amount(recoveredAmount)
                  : 0,
                outstandingAmount: expectedAmount,
                reconciliationError,
              },
            },
          )
          .exec();
      } else {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        const amountMismatch = errorMessage.includes('amount mismatch');
        await this.ledger
          .updateOne(
            { id: checkpoint.id, collectionStatus: 'POSTING' },
            {
              $set: {
                collectionStatus: amountMismatch ? 'NOT_READY' : 'PROJECTED',
                postingAt: null,
                reconciliationError: errorMessage,
              },
            },
          )
          .exec();
        this.logger.warn(
          'Could not post overdue charge for loan [redacted]: [redacted]',
        );
      }
    }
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
    const body =
      daysUntilDue === 3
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
