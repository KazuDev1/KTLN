import type { FineractLoanSchedulePeriod } from '@integrations/integration.types';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { overdueObligationSemantics } from './borrower-obligation-semantics';
import type { OverdueServicingService } from './overdue-servicing.service';

export function safeMoney(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}

/**
 * Fineract is the source of truth after disbursement. Normalize its raw
 * schedule once so every client sees the same due/paid/remaining values.
 */
export function normalizeOfficialRepaymentSchedule(loan: any, coreLoan: any) {
  const periods: (FineractLoanSchedulePeriod & {
    installmentNumber?: number;
    principal?: number;
    interest?: number;
    fees?: number;
    penalties?: number;
    total?: number;
  })[] = coreLoan.repaymentSchedule?.periods ?? [];
  const rawPeriods = periods
    .filter((period) => Number(period.period ?? period.installmentNumber) > 0)
    .sort(
      (a, b) =>
        Number(a.period ?? a.installmentNumber) -
        Number(b.period ?? b.installmentNumber),
    );
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const money = (value: unknown): number => {
    const parsed = Number(value ?? 0);
    if (
      !Number.isFinite(parsed) ||
      parsed < 0 ||
      !Number.isSafeInteger(Math.round(parsed))
    ) {
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
    }
    return Math.round(parsed);
  };
  const date = (value: unknown): string | null => {
    if (typeof value === 'string') {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    }
    if (!Array.isArray(value) || value.length < 3) return null;
    const [year, month, day] = value.map(Number);
    if (![year, month, day].every(Number.isInteger)) return null;
    const result = new Date(Date.UTC(year, month - 1, day));
    return Number.isNaN(result.getTime()) ? null : result.toISOString();
  };

  let totalPrincipal = 0;
  let totalInterest = 0;
  let totalFees = 0;
  let totalPenalties = 0;
  let totalRepayment = 0;
  let paidTotal = 0;
  let remainingPrincipal = 0;
  let remainingInterest = 0;
  let remainingFees = 0;
  let remainingPenalties = 0;
  let remainingTotal = 0;
  const installments = rawPeriods.map((period) => {
    const principalDue = money(period.principalDue ?? period.principal);
    const interestDue = money(period.interestDue ?? period.interest);
    const feesDue = money(period.feeChargesDue ?? period.fees);
    const penaltyDue = money(period.penaltyChargesDue ?? period.penalties);
    const principalPaid = Math.min(principalDue, money(period.principalPaid));
    const interestPaid = Math.min(interestDue, money(period.interestPaid));
    const feesPaid = Math.min(feesDue, money(period.feeChargesPaid));
    const penaltyPaid = Math.min(penaltyDue, money(period.penaltyChargesPaid));
    const componentTotal = principalDue + interestDue + feesDue + penaltyDue;
    const reportedTotal = money(period.totalDueForPeriod ?? period.total);
    // Prefer the provider's period total when it contains a charge that is
    // not represented by a component field, while never undercharging the
    // sum of the known obligations.
    const totalDue = Math.max(componentTotal, reportedTotal);
    const totalPaid = principalPaid + interestPaid + feesPaid + penaltyPaid;
    const periodRemaining = totalDue - totalPaid;
    const dueDate = date(period.dueDate);

    totalPrincipal += principalDue;
    totalInterest += interestDue;
    totalFees += feesDue;
    totalPenalties += penaltyDue;
    totalRepayment += totalDue;
    paidTotal += totalPaid;
    remainingPrincipal += principalDue - principalPaid;
    remainingInterest += interestDue - interestPaid;
    remainingFees += feesDue - feesPaid;
    remainingPenalties += penaltyDue - penaltyPaid;
    remainingTotal += periodRemaining;

    return {
      installmentNumber: Number(period.period ?? period.installmentNumber),
      dueDate,
      principal: principalDue,
      interest: interestDue,
      total: totalDue,
      principalDue,
      interestDue,
      feesDue,
      penaltyDue,
      principalPaid,
      interestPaid,
      feesPaid,
      penaltyPaid,
      principalRemaining: principalDue - principalPaid,
      interestRemaining: interestDue - interestPaid,
      feesRemaining: feesDue - feesPaid,
      penaltyRemaining: penaltyDue - penaltyPaid,
      totalPaid,
      remainingTotal: periodRemaining,
      status:
        periodRemaining === 0
          ? 'PAID'
          : dueDate && new Date(dueDate) < today
            ? 'OVERDUE'
            : 'PENDING',
    };
  });
  const isClosed =
    loan.status === 'COMPLETED' ||
    ['loanStatusType.closed.obligations.met', 'loanStatusType.closed'].includes(
      coreLoan.status?.code,
    );
  if (isClosed) {
    // Fineract may retain its original future schedule after foreclosure.
    // A closed account has no borrower-payable schedule balance.
    for (const installment of installments) {
      installment.totalPaid = installment.total;
      installment.principalRemaining = 0;
      installment.interestRemaining = 0;
      installment.feesRemaining = 0;
      installment.penaltyRemaining = 0;
      installment.remainingTotal = 0;
      installment.status = 'PAID';
    }
    remainingPrincipal = 0;
    remainingInterest = 0;
    remainingFees = 0;
    remainingPenalties = 0;
    remainingTotal = 0;
    paidTotal = totalRepayment;
  }
  const nextIndex = isClosed
    ? -1
    : installments.findIndex((item) => item.remainingTotal > 0);
  if (nextIndex >= 0)
    installments[nextIndex].status =
      installments[nextIndex].status === 'OVERDUE' ? 'OVERDUE' : 'DUE';

  const semanticInstallments = installments.map((item) => ({
    ...item,
    obligation: overdueObligationSemantics({
      normalInterest: item.interestRemaining,
      overduePrincipal:
        item.dueDate && new Date(item.dueDate) < today
          ? item.principalRemaining
          : 0,
      unpaidDueInterest:
        item.dueDate && new Date(item.dueDate) < today
          ? item.interestRemaining
          : 0,
      overdueChargeTotal: item.penaltyRemaining,
    }),
  }));
  const repaymentType =
    loan.repaymentType ??
    (installments.length === 1 ? 'BULLET' : 'INSTALLMENT');
  return {
    loanId: loan.id,
    repaymentType,
    currency: loan.currency ?? 'VND',
    principal: totalPrincipal,
    totalPrincipal,
    totalInterest,
    totalFees,
    totalPenalties,
    totalRepayment,
    totalPaid: paidTotal,
    paymentProgressPercent:
      totalRepayment > 0
        ? Math.min(
            100,
            Math.max(0, Math.round((paidTotal / totalRepayment) * 100)),
          )
        : 0,
    remainingPrincipal,
    remainingInterest,
    remainingFees,
    remainingPenalties,
    remainingTotal,
    // The schedule's remainingPrincipal is a scheduled component sum. The
    // provider summary is the actual principal authority after repayments.
    scheduledRemainingPrincipal: remainingPrincipal,
    actualOutstandingPrincipal: safeMoney(
      coreLoan.summary?.principalOutstanding ?? remainingPrincipal,
    ),
    fineractOutstanding: {
      principal: safeMoney(
        coreLoan.summary?.principalOutstanding ?? remainingPrincipal,
      ),
      interest:
        coreLoan.summary?.interestOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.interestOutstanding),
      fees:
        coreLoan.summary?.feeChargesOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.feeChargesOutstanding),
      penalties:
        coreLoan.summary?.penaltyChargesOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.penaltyChargesOutstanding),
      total:
        coreLoan.summary?.totalOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.totalOutstanding),
    },
    obligation: overdueObligationSemantics({
      normalInterest: remainingInterest,
      overduePrincipal: semanticInstallments.reduce(
        (sum, item) => sum + (item.obligation.overduePrincipal ?? 0),
        0,
      ),
      unpaidDueInterest: semanticInstallments.reduce(
        (sum, item) => sum + item.obligation.unpaidDueInterest,
        0,
      ),
      overdueChargeTotal: remainingPenalties,
    }),
    numberOfRepayments: installments.length,
    nextInstallment: nextIndex >= 0 ? semanticInstallments[nextIndex] : null,
    installments: semanticInstallments,
  };
}

export function applyOverdueProjection(
  schedule: ReturnType<typeof normalizeOfficialRepaymentSchedule>,
  overdue: Awaited<ReturnType<OverdueServicingService['project']>>,
) {
  const byInstallment = new Map(
    overdue.installments.map((item) => [item.installmentNumber, item]),
  );
  const installments = schedule.installments.map((installment) => {
    const item = byInstallment.get(installment.installmentNumber);
    const providerManaged =
      item?.overdueChargeCollectionStatus === 'PROVIDER_MANAGED';
    // The overdue ledger is keyed by installmentNumber and is the
    // canonical identity for locally accrued charges. A provider can
    // expose a boundary charge on the following period; never copy that
    // provider component into a future installment unless the provider
    // explicitly manages the charge for that period.
    const canonicalPenalty = providerManaged
      ? installment.penaltyDue
      : Math.max(0, Number(item?.remainingOverdueCharges ?? 0));
    const baseTotal =
      installment.principalDue + installment.interestDue + installment.feesDue;
    const canonicalTotal = baseTotal + canonicalPenalty;
    const totalPaid =
      installment.principalPaid +
      installment.interestPaid +
      installment.feesPaid;
    const remainingTotal = Math.max(0, canonicalTotal - totalPaid);
    return {
      ...installment,
      obligation: overdueObligationSemantics({
        normalInterest: installment.interestRemaining,
        overduePrincipal: item?.overdueDays
          ? installment.principalRemaining
          : 0,
        unpaidDueInterest: item?.overdueDays
          ? installment.interestRemaining
          : 0,
        overdueChargeTotal: providerManaged
          ? Math.max(0, canonicalPenalty - installment.penaltyPaid)
          : canonicalPenalty,
        evidence: item,
      }),
      penaltyDue: canonicalPenalty,
      penaltyPaid: providerManaged ? installment.penaltyPaid : 0,
      penaltyRemaining: providerManaged
        ? Math.max(0, canonicalPenalty - installment.penaltyPaid)
        : canonicalPenalty,
      total: canonicalTotal,
      totalPaid,
      remainingTotal,
      status:
        remainingTotal === 0
          ? 'PAID'
          : installment.dueDate && new Date(installment.dueDate) < new Date()
            ? 'OVERDUE'
            : 'PENDING',
      overdueDays: item?.overdueDays ?? 0,
      overduePrincipalInterest: item?.overduePrincipalInterest ?? 0,
      lateInterestOnUnpaidInterest: item?.lateInterestOnUnpaidInterest ?? 0,
      remainingOverdueCharges: item?.remainingOverdueCharges ?? 0,
      unpostedOverdueCharges: item?.unpostedOverdueCharges ?? 0,
      overdueTier: item?.tier?.resultingStatus ?? null,
      overdueChargeCollectionStatus:
        item?.overdueChargeCollectionStatus ?? 'NONE',
    };
  });
  const totalPrincipal = installments.reduce(
    (sum, item) => sum + item.principalDue,
    0,
  );
  const totalInterest = installments.reduce(
    (sum, item) => sum + item.interestDue,
    0,
  );
  const totalFees = installments.reduce((sum, item) => sum + item.feesDue, 0);
  const totalPenalties = installments.reduce(
    (sum, item) => sum + item.penaltyDue,
    0,
  );
  const totalRepayment = installments.reduce(
    (sum, item) => sum + item.total,
    0,
  );
  const totalPaid = installments.reduce((sum, item) => sum + item.totalPaid, 0);
  const remainingPrincipal = installments.reduce(
    (sum, item) => sum + item.principalRemaining,
    0,
  );
  const remainingInterest = installments.reduce(
    (sum, item) => sum + item.interestRemaining,
    0,
  );
  const remainingFees = installments.reduce(
    (sum, item) => sum + item.feesRemaining,
    0,
  );
  const remainingPenalties = installments.reduce(
    (sum, item) => sum + item.penaltyRemaining,
    0,
  );
  const remainingTotal = installments.reduce(
    (sum, item) => sum + item.remainingTotal,
    0,
  );
  const obligation = overdueObligationSemantics({
    normalInterest: remainingInterest,
    overduePrincipal: installments.reduce(
      (sum, item) => sum + (item.obligation.overduePrincipal ?? 0),
      0,
    ),
    unpaidDueInterest: installments.reduce(
      (sum, item) => sum + item.obligation.unpaidDueInterest,
      0,
    ),
    overdueChargeTotal: remainingPenalties,
    evidence: installments.every(
      (item) => item.obligation.overdueComponentStatus === 'CLASSIFIED',
    )
      ? {
          overduePrincipalInterest: installments.reduce(
            (sum, item) =>
              sum + (item.obligation.overduePrincipalInterest ?? 0),
            0,
          ),
          lateInterestOnUnpaidInterest: installments.reduce(
            (sum, item) =>
              sum + (item.obligation.lateInterestOnUnpaidInterest ?? 0),
            0,
          ),
        }
      : undefined,
  });
  return {
    ...schedule,
    obligation,
    totalPrincipal,
    totalInterest,
    totalFees,
    totalPenalties,
    totalRepayment,
    totalPaid,
    paymentProgressPercent:
      totalRepayment > 0
        ? Math.min(
            100,
            Math.max(0, Math.round((totalPaid / totalRepayment) * 100)),
          )
        : 0,
    remainingPrincipal,
    remainingInterest,
    remainingFees,
    remainingPenalties,
    remainingTotal,
    installments,
    nextInstallment: schedule.nextInstallment
      ? (installments.find(
          (item) =>
            item.installmentNumber ===
            schedule.nextInstallment?.installmentNumber,
        ) ?? null)
      : null,
    repaymentStatus: overdue.repaymentStatus,
    overdueType: overdue.overdueType,
    overdueDays: overdue.overdueDays,
    actualOutstandingPrincipal: overdue.actualPrincipalOutstanding,
    overdueBreakdown: {
      obligation,
      overduePrincipalOutstanding: overdue.installments
        .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
        .reduce((total, item) => total + item.principalRemaining, 0),
      overdueInstallmentInterestOutstanding: overdue.installments
        .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
        .reduce((total, item) => total + item.interestRemaining, 0),
      overduePrincipalInterest: overdue.installments.reduce(
        (total, item) => total + item.overduePrincipalInterest,
        0,
      ),
      lateInterestOnUnpaidInterest: overdue.installments.reduce(
        (total, item) => total + item.lateInterestOnUnpaidInterest,
        0,
      ),
      penaltyBaseAmount: overdue.installments
        .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
        .reduce((total, item) => total + item.penaltyBaseAmount, 0),
      annualOverduePrincipalRate: overdue.installments
        .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
        .reduce(
          (rate, item) => Math.max(rate, item.annualOverduePrincipalRate),
          0,
        ),
      annualLateInterestRate: overdue.installments
        .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
        .reduce((rate, item) => Math.max(rate, item.annualLateInterestRate), 0),
      providerPenaltyOutstanding: overdue.installments.reduce(
        (total, item) => total + item.providerPenaltyOutstanding,
        0,
      ),
      projectedChargeAmount: overdue.remainingOverdueCharges,
      unpostedChargeAmount: overdue.unpostedOverdueCharges,
    },
    overduePolicy: {
      gracePeriodDays: overdue.config.gracePeriodDays,
      penaltyStartAfterDays: overdue.config.penaltyStartAfterDays,
      defaultAfterDays: overdue.config.defaultAfterDays,
      overduePrincipalRateMultiplier:
        overdue.config.overduePrincipalRateMultiplier,
      lateInterestAnnualRate: overdue.config.lateInterestAnnualRate,
      penaltyBase: overdue.config.penaltyBase,
      maxOverdueChargePercent: overdue.config.maxOverdueChargePercent,
      maxOverdueChargeAmount: overdue.config.maxOverdueChargeAmount,
      stopNormalInterestAtDefault: overdue.config.stopNormalInterestAtDefault,
      stopPenaltyAtDefault: overdue.config.stopPenaltyAtDefault,
    },
    overdueTier: overdue.overdueTier?.resultingStatus ?? null,
    remainingOverdueCharges: overdue.remainingOverdueCharges,
    unpostedOverdueCharges: overdue.unpostedOverdueCharges,
  };
}

export function scheduleSummary(
  schedule:
    | ReturnType<typeof normalizeOfficialRepaymentSchedule>
    | ReturnType<typeof applyOverdueProjection>,
) {
  const next = schedule.nextInstallment;
  return {
    numberOfRepayments: schedule.numberOfRepayments,
    remainingTotal: schedule.remainingTotal,
    nextInstallment: next && {
      installmentNumber: next.installmentNumber,
      dueDate: next.dueDate,
      remainingTotal: next.remainingTotal,
      status: next.status,
    },
  };
}
