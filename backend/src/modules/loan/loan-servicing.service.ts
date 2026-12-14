import { toDecimal128 } from '@common/utils/decimal.util';
import { FineractService } from '@modules/fineract/fineract.service';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { HydratedDocument, QueryFilter } from 'mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { debtGroupFor, isValidDebtGroup } from './loan-debt-group';
import { LOAN_SERVICING_STATUSES } from './loan-servicing-snapshot';
import { LoanSnapshotsService } from './loan-snapshots.service';
import { LoanWorkflowService } from './loan-workflow.service';
import { OverdueServicingService } from './overdue-servicing.service';
import {
  applyOverdueProjection,
  normalizeOfficialRepaymentSchedule,
  scheduleSummary,
} from './repayment-schedule';
import { Loan } from './schemas/loan.schema';
import { forEachServicingItem } from './servicing-pool';

@Injectable()
export class LoanServicingService {
  private readonly logger = new Logger(LoanServicingService.name);
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    private readonly fineract: FineractService,
    @Inject(OverdueServicingService)
    @Optional()
    private readonly overdueServicing: OverdueServicingService | undefined,
    @Inject(BorrowingCapacityService)
    @Optional()
    private readonly borrowingCapacity: BorrowingCapacityService | undefined,
    private readonly workflow: LoanWorkflowService,
    private readonly snapshots: LoanSnapshotsService,
  ) {}

  async syncLoanServicing(
    loanId: string,
    options: { recalculateDebt?: boolean } = {},
  ) {
    const loan = await this.loans.findOne({ id: loanId }).exec();
    if (!loan) return null;
    const snapshot = await this.syncServicingSnapshot(loan);
    if (!snapshot) {
      if (loan.status === 'ACTIVE' || loan.status === 'OVERDUE')
        await this.recordDebtGroup(loan.borrowerId, null);
      return null;
    }
    if (options.recalculateDebt !== false) {
      await this.recalculateBorrowerDebtGroup(
        loan.borrowerId,
        new Map([[snapshot.id, snapshot.group]]),
      );
    } else if (snapshot.group === null && loan.status !== 'COMPLETED') {
      await this.recordDebtGroup(loan.borrowerId, null);
    }
    return loan;
  }

  private async syncServicingSnapshot(loan: HydratedDocument<Loan>) {
    const id = loan.fineractLoanId;
    if (!id?.trim()) return null;

    let coreLoan: any;
    try {
      coreLoan = await this.fineract.getLoan(id);
    } catch {
      this.logger.error('Failed to sync loan servicing for [redacted]');
      return null;
    }

    if (!coreLoan?.summary || !Object.keys(coreLoan.summary).length)
      return null;

    if (coreLoan.summary.principalOutstanding != null) {
      loan.outstandingPrincipal = toDecimal128(
        coreLoan.summary.principalOutstanding,
      );
    }

    if (
      [
        'loanStatusType.closed.obligations.met',
        'loanStatusType.closed',
      ].includes(coreLoan.status?.code)
    ) {
      loan.status = 'COMPLETED';
    } else if (coreLoan.status?.code === 'loanStatusType.overdue') {
      loan.status = 'OVERDUE';
    } else if (coreLoan.status?.code === 'loanStatusType.active') {
      loan.status = 'ACTIVE';
    }

    loan.servicingScheduleSyncedAt = new Date();
    loan.nextInstallmentDueAt = null;
    loan.servicingScheduleAvailable = false;
    loan.servicingSummary = null;
    let schedule:
      ReturnType<typeof normalizeOfficialRepaymentSchedule> | undefined;
    const schedulePeriods = (
      coreLoan as { repaymentSchedule?: { periods?: unknown[] } }
    ).repaymentSchedule?.periods;
    if (Array.isArray(schedulePeriods) && schedulePeriods.length > 0) {
      try {
        schedule = normalizeOfficialRepaymentSchedule(loan, coreLoan);
        if (!this.overdueServicing)
          loan.servicingSummary = scheduleSummary(schedule);
        const nextDueDate = schedule.nextInstallment?.dueDate;
        if (!schedule.nextInstallment) {
          loan.servicingScheduleAvailable = true;
        } else if (nextDueDate) {
          const parsedDueDate = new Date(nextDueDate);
          if (Number.isFinite(parsedDueDate.getTime())) {
            loan.nextInstallmentDueAt = parsedDueDate;
            loan.servicingScheduleAvailable = true;
          }
        }
      } catch {
        // Schedule data is a monitoring projection; it must not block overdue reconciliation.
      }
    }

    if (this.overdueServicing && !loan.overduePolicySnapshot) {
      const config = await this.overdueServicing.configurationForLoan(loan);
      const snapshotAt = new Date();
      const snapshot = await this.loans
        .findOneAndUpdate(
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
              // Legacy loans begin new accrual at this one-time activation;
              // their DPD still reflects the original due date.
              overdueAccrualEffectiveAt: snapshotAt,
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      const persisted =
        snapshot ?? (await this.loans.findOne({ id: loan.id }).exec());
      if (persisted?.overduePolicySnapshot) {
        loan.overduePolicySnapshot = persisted.overduePolicySnapshot;
        loan.penaltyRuleVersion = persisted.penaltyRuleVersion;
        loan.legalPolicyVersion = persisted.legalPolicyVersion;
        loan.creditPenaltyRuleVersion = persisted.creditPenaltyRuleVersion;
        loan.overdueAccrualEffectiveAt = persisted.overdueAccrualEffectiveAt;
      }
    } else if (this.overdueServicing && !loan.overdueAccrualEffectiveAt) {
      const effectiveAt = new Date();
      const persisted = await this.loans
        .findOneAndUpdate(
          { id: loan.id, overdueAccrualEffectiveAt: null },
          { $set: { overdueAccrualEffectiveAt: effectiveAt } },
          { returnDocument: 'after' },
        )
        .exec();
      const effectiveSnapshot =
        persisted ?? (await this.loans.findOne({ id: loan.id }).exec());
      loan.overdueAccrualEffectiveAt =
        effectiveSnapshot?.overdueAccrualEffectiveAt ?? effectiveAt;
    }
    await loan.save();
    if (this.overdueServicing && coreLoan.repaymentSchedule?.periods?.length) {
      let defaultTransitionDate: Date | null = null;
      let defaultCutoffProjection: any = null;
      if (
        !loan.defaultDebtSnapshot &&
        typeof (this.overdueServicing as any).defaultTransitionDate ===
          'function'
      ) {
        defaultTransitionDate =
          await this.overdueServicing.defaultTransitionDate(loan, coreLoan);
        if (defaultTransitionDate) {
          // Freeze all accruals through the last day before DEFAULTED. This
          // reconciliation deliberately happens before the live DPD 91+
          // projection can apply the post-default stop flags.
          const cutoffAt = new Date(
            defaultTransitionDate.getTime() - 86_400_000,
          );
          defaultCutoffProjection = await this.overdueServicing.reconcile(
            loan,
            coreLoan,
            cutoffAt,
          );
        }
      }
      const overdue = await this.overdueServicing.reconcile(loan, coreLoan);
      if (schedule) {
        try {
          loan.servicingSummary = scheduleSummary(
            applyOverdueProjection(schedule, overdue),
          );
        } catch {
          this.logger.warn(
            'Unable to cache schedule summary, use the live schedule instead',
          );
        }
      }
      loan.repaymentStatus = overdue.repaymentStatus;
      loan.overdueType = overdue.overdueType ?? null;
      loan.overdueDays = overdue.overdueDays;
      loan.overdueTierId = overdue.overdueTier?.id ?? null;
      if (overdue.repaymentStatus && loan.status === 'ACTIVE') {
        loan.status = 'OVERDUE';
      }
      if (overdue.repaymentStatus === 'DEFAULTED') {
        const capturedAt =
          defaultTransitionDate ?? loan.defaultedAt ?? new Date();
        const cutoffAt = new Date(capturedAt.getTime() - 86_400_000);
        await this.snapshots.captureDefaultDebtSnapshot(
          loan,
          coreLoan,
          defaultCutoffProjection ?? overdue,
          capturedAt,
          defaultCutoffProjection ? cutoffAt : capturedAt,
        );
      }
      await loan.save();
    }
    if (loan.status === 'ACTIVE') {
      await this.workflow.activateLoanInvestments(loan.id);
    }
    if (['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status)) {
      await this.borrowingCapacity?.releaseApplication(String(loan.id));
    }

    return { id, group: debtGroupFor(coreLoan) };
  }

  async syncOpenLoanServicing(ownsLease: () => boolean = () => true) {
    const dueForSync = {
      $or: [
        { status: { $in: [...LOAN_SERVICING_STATUSES] } },
        {
          status: 'COMPLETED',
          fineractLoanId: { $type: 'string' },
          servicingScheduleSyncedAt: null,
        },
        {
          status: 'COMPLETED',
          fineractLoanId: { $type: 'string' },
          servicingScheduleSyncedAt: { $lt: new Date(Date.now() - 86_400_000) },
        },
      ],
    } satisfies QueryFilter<Loan>;
    const cursor = this.loans
      .find(dueForSync)
      .select('id borrowerId fineractLoanId')
      .sort({ _id: 1 })
      .cursor();
    const borrowerIds = new Set<string>();
    const groups = new Map<string, number | null>();
    // Keep only the numeric group per loan, never the full payment schedule.
    let scanned = 0;
    let synced = 0;
    let skipped = 0;
    let failed = 0;
    await forEachServicingItem(cursor, ownsLease, async (candidate) => {
      if (!ownsLease()) throw new Error('Servicing lease expired');
      scanned += 1;
      try {
        // The loan may have been removed or settled since the cursor opened.
        const loan = await this.loans
          .findOne({ id: candidate.id, ...dueForSync })
          .exec();
        if (!loan) {
          skipped++;
          return;
        }
        borrowerIds.add(loan.borrowerId);
        if (loan.fineractLoanId) groups.set(loan.fineractLoanId, null);
        const snapshot = await this.syncServicingSnapshot(loan);
        if (!snapshot) {
          failed++;
          return;
        }
        groups.set(snapshot.id, snapshot.group);
        synced++;
      } catch {
        borrowerIds.add(candidate.borrowerId);
        if (candidate.fineractLoanId)
          groups.set(candidate.fineractLoanId, null);
        failed += 1;
        this.logger.warn('Servicing sync failed for [redacted]');
      }
    });
    // A pending borrower's last loan may have closed since the failed run.
    const pending = this.borrowerProfiles
      .find({ debtGroupVerificationPending: true })
      .select('userId -_id')
      .lean()
      .cursor();
    for await (const profile of pending) borrowerIds.add(profile.userId);
    let debtGroupFailures = 0;
    await forEachServicingItem(borrowerIds, ownsLease, async (borrowerId) => {
      if (!ownsLease()) throw new Error('Servicing lease expired');
      try {
        if (!(await this.recalculateBorrowerDebtGroup(borrowerId, groups)))
          debtGroupFailures++;
      } catch {
        debtGroupFailures++;
        this.logger.warn('Debt group sync failed for [redacted]');
      }
    });
    return {
      scanned,
      synced,
      skipped,
      failed,
      debtGroupFailures,
      borrowers: borrowerIds.size,
    };
  }

  private async recordDebtGroup(borrowerId: string, group: number | null) {
    const fields =
      group === null
        ? { debtGroupVerificationPending: true }
        : { debtGroup: group, debtGroupVerificationPending: false };
    const result = await this.borrowerProfiles
      .updateOne({ userId: borrowerId }, { $set: fields })
      .exec();
    return group !== null && result.matchedCount > 0;
  }

  async recalculateBorrowerDebtGroup(
    borrowerId: string,
    groups = new Map<string, number | null>(),
  ) {
    const activeLoans = await this.loans
      .find({
        borrowerId,
        status: { $in: [...LOAN_SERVICING_STATUSES] },
      })
      .select('fineractLoanId')
      .lean()
      .exec();

    let maxGroup = 1;

    for (const activeLoan of activeLoans) {
      const id = activeLoan.fineractLoanId;
      if (!id?.trim()) return this.recordDebtGroup(borrowerId, null);
      const group = groups.has(id)
        ? groups.get(id)
        : debtGroupFor(await this.fineract.getLoan(id).catch(() => null));
      // Partial input must never lower a borrower's recorded risk.
      if (!isValidDebtGroup(group))
        return this.recordDebtGroup(borrowerId, null);
      maxGroup = Math.max(maxGroup, group);
    }

    return this.recordDebtGroup(borrowerId, maxGroup);
  }
}
