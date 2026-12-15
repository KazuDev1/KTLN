import type {
  OverdueConfiguration,
  OverdueTierRule,
} from '@modules/system-settings/overdue-policy.types';
import { DEFAULT_LEGAL_LENDING_POLICY } from '@modules/system-settings/legal-lending-policy.service';

const DAY_MS = 86_400_000;

export interface OverdueInstallmentInput {
  installmentNumber: number;
  dueDate: Date;
  principalDue: number;
  interestDue: number;
  principalPaid: number;
  interestPaid: number;
  /** Amount already earned in earlier, immutable ledger intervals. */
  previouslyAccrued?: number;
  previouslyAccruedPrincipalInterest?: number;
  previouslyAccruedLateInterest?: number;
  previouslyAccruedPrincipalInterestExact?: number;
  previouslyAccruedLateInterestExact?: number;
  /** Chargeable days since policy activation; can differ from total DPD. */
  accrualDays?: number;
  previouslyAccrualDays?: number;
  /** Base frozen at the first overdue interval for the lifetime cap. */
  originalOverdueBase?: number;
  /** Fineract's loan-level principal outstanding, when the policy uses it. */
  loanPrincipalOutstanding?: number;
  /** True after the one-time DEFAULTED transition has been persisted. */
  defaulted?: boolean;
}

export interface OverdueInstallmentCalculation {
  installmentNumber: number;
  overdueDays: number;
  accrualDays: number;
  tier: OverdueTierRule | null;
  principalRemaining: number;
  interestRemaining: number;
  remainingBase: number;
  penaltyBaseAmount: number;
  originalOverdueBase: number;
  annualOverduePrincipalRate: number;
  annualLateInterestRate: number;
  overduePrincipalInterest: number;
  lateInterestOnUnpaidInterest: number;
  overduePrincipalInterestExact: number;
  lateInterestOnUnpaidInterestExact: number;
  accruedAmount: number;
  configuredCap: number | null;
  legalCap: number;
  capped: boolean;
}

export function utcDay(value: Date): number {
  return Date.UTC(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
  );
}

export function calculateOverdueInstallment(
  input: OverdueInstallmentInput,
  annualInterestRatePercent: number,
  config: OverdueConfiguration,
  asOf = new Date(),
): OverdueInstallmentCalculation {
  const gracePeriodDays =
    Number.isSafeInteger(config.gracePeriodDays) && config.gracePeriodDays >= 0
      ? config.gracePeriodDays
      : 0;
  // The configured value is an absolute overdue day including grace. This
  // calculator's overdueDays already excludes grace, so translate it back to
  // the post-grace interval (the first day after grace).
  const absolutePenaltyStartDay = gracePeriodDays + 1;
  const penaltyStartAfterDays = absolutePenaltyStartDay - gracePeriodDays;
  const penaltyBase = config.penaltyBase ?? 'INSTALLMENT_REMAINING';
  const stopPenaltyAtDefault = config.stopPenaltyAtDefault ?? true;
  const overdueDays = Math.max(
    0,
    Math.floor((utcDay(asOf) - utcDay(input.dueDate)) / DAY_MS) -
      gracePeriodDays,
  );
  const principalRemaining = Math.max(
    0,
    input.principalDue - input.principalPaid,
  );
  const interestRemaining = Math.max(0, input.interestDue - input.interestPaid);
  const remainingBase = principalRemaining + interestRemaining;
  const principalPenaltyBase =
    penaltyBase === 'LOAN_PRINCIPAL_OUTSTANDING' &&
    input.loanPrincipalOutstanding != null
      ? Math.max(0, input.loanPrincipalOutstanding)
      : principalRemaining;
  const penaltyBaseAmount = principalPenaltyBase + interestRemaining;
  const originalOverdueBase = Math.max(
    0,
    input.originalOverdueBase ?? penaltyBaseAmount,
  );
  const accrualDays = Math.max(
    0,
    input.accrualDays ?? Math.max(0, overdueDays - penaltyStartAfterDays + 1),
  );
  const intervalDays = Math.max(
    0,
    accrualDays - (input.previouslyAccrualDays ?? 0),
  );
  const tier =
    config.enabled && remainingBase > 0
      ? (config.tiers.find(
          (candidate) =>
            overdueDays >= candidate.minOverdueDays &&
            (candidate.maxOverdueDays === null ||
              overdueDays <= candidate.maxOverdueDays),
        ) ?? null)
      : null;
  const inTermAnnualRate = Math.max(0, annualInterestRatePercent) / 100;
  const annualOverduePrincipalRate = Math.min(
    inTermAnnualRate * config.overduePrincipalRateMultiplier,
    inTermAnnualRate *
      DEFAULT_LEGAL_LENDING_POLICY.overduePrincipalRateMultiplierMax,
  );
  const annualLateInterestRate = Math.min(
    config.lateInterestAnnualRate,
    DEFAULT_LEGAL_LENDING_POLICY.lateInterestOnInterestMaxRate,
  );
  const previousPrincipalInterest = Math.max(
    0,
    input.previouslyAccruedPrincipalInterestExact ??
      input.previouslyAccruedPrincipalInterest ??
      0,
  );
  const previousLateInterest = Math.max(
    0,
    input.previouslyAccruedLateInterestExact ??
      input.previouslyAccruedLateInterest ??
      0,
  );
  const chargeableIntervalDays =
    config.penaltyEnabled && !(input.defaulted && stopPenaltyAtDefault)
      ? intervalDays
      : 0;
  // Keep fractional VND precision in the ledger inputs and round only the
  // cumulative amount. Daily reconciliation then does not lose small balances
  // to repeated per-day rounding.
  const legalPrincipalExact =
    previousPrincipalInterest +
    (principalPenaltyBase *
      inTermAnnualRate *
      DEFAULT_LEGAL_LENDING_POLICY.overduePrincipalRateMultiplierMax *
      chargeableIntervalDays) /
      365;
  const legalLateExact =
    previousLateInterest +
    (interestRemaining *
      DEFAULT_LEGAL_LENDING_POLICY.lateInterestOnInterestMaxRate *
      chargeableIntervalDays) /
      365;
  const legalCap = Math.floor(legalPrincipalExact + legalLateExact);
  const rawPrincipalExact =
    previousPrincipalInterest +
    (principalPenaltyBase *
      annualOverduePrincipalRate *
      chargeableIntervalDays) /
      365;
  const rawLateExact =
    previousLateInterest +
    (interestRemaining * annualLateInterestRate * chargeableIntervalDays) / 365;
  const percentCap =
    config.maxOverdueChargePercent === null
      ? null
      : Math.floor(
          (originalOverdueBase * config.maxOverdueChargePercent) / 100,
        );
  const configuredCap = [percentCap, config.maxOverdueChargeAmount]
    .filter((value): value is number => value !== null)
    .reduce<number | null>(
      (cap, value) => (cap === null ? value : Math.min(cap, value)),
      null,
    );
  const previous = Math.max(0, input.previouslyAccrued ?? 0);
  const calculation =
    config.penaltyEnabled &&
    remainingBase > 0 &&
    overdueDays >= penaltyStartAfterDays
      ? Math.max(previous, Math.floor(rawPrincipalExact + rawLateExact))
      : previous;
  const accruedAmount = Math.min(
    calculation,
    configuredCap ?? Number.MAX_SAFE_INTEGER,
    Math.max(previous, legalCap),
  );
  const overduePrincipalInterest = Math.min(
    Math.floor(rawPrincipalExact),
    accruedAmount,
  );
  const lateInterestOnUnpaidInterest = Math.max(
    0,
    accruedAmount - overduePrincipalInterest,
  );
  return {
    installmentNumber: input.installmentNumber,
    overdueDays,
    accrualDays,
    tier,
    principalRemaining,
    interestRemaining,
    remainingBase,
    penaltyBaseAmount,
    originalOverdueBase,
    annualOverduePrincipalRate,
    annualLateInterestRate,
    overduePrincipalInterest,
    lateInterestOnUnpaidInterest,
    overduePrincipalInterestExact: rawPrincipalExact,
    lateInterestOnUnpaidInterestExact: rawLateExact,
    accruedAmount,
    configuredCap,
    legalCap,
    capped: configuredCap !== null && accruedAmount >= configuredCap,
  };
}
