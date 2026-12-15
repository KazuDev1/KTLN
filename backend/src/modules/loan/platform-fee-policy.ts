import { randomUUID } from 'crypto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

export type PlatformFeeTier = {
  id: string;
  minLoanAmount: number;
  /** Inclusive upper bound; null means no upper bound. */
  maxLoanAmount: number | null;
  /** Fractional rate: 0.005 means 0.5%. */
  percentageRate: number;
  fixedAmount: number;
  minFee: number | null;
  maxFee: number | null;
  enabled: boolean;
  priority: number;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type PlatformFeePolicy = {
  policyVersion: number;
  tiers: PlatformFeeTier[];
};

export type PlatformFeeSnapshot = {
  policyVersion: number;
  tierId: string;
  percentageRate: number;
  percentageAmount: number;
  fixedAmount: number;
  minFee: number | null;
  maxFee: number | null;
  platformFee: number;
  grossPrincipal: number;
  netDisbursementAmount: number;
};

const EXAMPLE_CREATED_AT = '2026-01-01T00:00:00.000Z';

/** Editable starter configuration. Rates are data, not embedded calculation rules. */
export const DEFAULT_PLATFORM_FEE_POLICY: PlatformFeePolicy = {
  policyVersion: 1,
  tiers: [
    {
      id: 'example-0-5m',
      minLoanAmount: 0,
      maxLoanAmount: 5_000_000,
      percentageRate: 0.005,
      fixedAmount: 30_000,
      minFee: null,
      maxFee: null,
      enabled: true,
      priority: 1,
      version: 1,
      createdAt: EXAMPLE_CREATED_AT,
      updatedAt: EXAMPLE_CREATED_AT,
    },
    {
      id: 'example-5m-20m',
      minLoanAmount: 5_000_001,
      maxLoanAmount: 20_000_000,
      percentageRate: 0.007,
      fixedAmount: 50_000,
      minFee: null,
      maxFee: null,
      enabled: true,
      priority: 2,
      version: 1,
      createdAt: EXAMPLE_CREATED_AT,
      updatedAt: EXAMPLE_CREATED_AT,
    },
    {
      id: 'example-20m-50m',
      minLoanAmount: 20_000_001,
      maxLoanAmount: 50_000_000,
      percentageRate: 0.009,
      fixedAmount: 100_000,
      minFee: null,
      maxFee: null,
      enabled: true,
      priority: 3,
      version: 1,
      createdAt: EXAMPLE_CREATED_AT,
      updatedAt: EXAMPLE_CREATED_AT,
    },
    {
      id: 'example-50m-100m',
      minLoanAmount: 50_000_001,
      maxLoanAmount: 100_000_000,
      percentageRate: 0.01,
      fixedAmount: 200_000,
      minFee: null,
      maxFee: null,
      enabled: true,
      priority: 4,
      version: 1,
      createdAt: EXAMPLE_CREATED_AT,
      updatedAt: EXAMPLE_CREATED_AT,
    },
    {
      id: 'example-over-100m',
      minLoanAmount: 100_000_001,
      maxLoanAmount: null,
      percentageRate: 0.012,
      fixedAmount: 300_000,
      minFee: null,
      maxFee: null,
      enabled: true,
      priority: 5,
      version: 1,
      createdAt: EXAMPLE_CREATED_AT,
      updatedAt: EXAMPLE_CREATED_AT,
    },
  ],
};

const finiteNonNegative = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

function sameTierTerms(a: PlatformFeeTier, b: PlatformFeeTier): boolean {
  return (
    a.minLoanAmount === b.minLoanAmount &&
    a.maxLoanAmount === b.maxLoanAmount &&
    a.percentageRate === b.percentageRate &&
    a.fixedAmount === b.fixedAmount &&
    a.minFee === b.minFee &&
    a.maxFee === b.maxFee &&
    a.enabled === b.enabled &&
    a.priority === b.priority
  );
}

export function normalizePlatformFeePolicy(
  input: Record<string, unknown>,
  previous?: PlatformFeePolicy,
): PlatformFeePolicy {
  if (!Array.isArray(input.tiers)) {
    throw new AppException(ErrorCode.VALIDATION_ERROR, {
      message: 'tiers must be an array',
    });
  }
  const now = new Date().toISOString();
  const oldById = new Map(
    (previous?.tiers ?? []).map((tier) => [tier.id, tier]),
  );
  const ids = new Set<string>();
  const tiers = input.tiers.map((raw: any, index): PlatformFeeTier => {
    const id =
      typeof raw?.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : randomUUID();
    const minLoanAmount = Number(raw?.minLoanAmount);
    const maxLoanAmount =
      raw?.maxLoanAmount == null || raw.maxLoanAmount === ''
        ? null
        : Number(raw.maxLoanAmount);
    const percentageRate = Number(raw?.percentageRate);
    const fixedAmount = Number(raw?.fixedAmount);
    const minFee =
      raw?.minFee == null || raw.minFee === '' ? null : Number(raw.minFee);
    const maxFee =
      raw?.maxFee == null || raw.maxFee === '' ? null : Number(raw.maxFee);
    const priority = Number(raw?.priority ?? index + 1);
    const old = oldById.get(id);
    if (
      ids.has(id) ||
      !Number.isInteger(minLoanAmount) ||
      minLoanAmount < 0 ||
      (maxLoanAmount !== null &&
        (!Number.isInteger(maxLoanAmount) || maxLoanAmount < minLoanAmount)) ||
      !finiteNonNegative(percentageRate) ||
      !finiteNonNegative(fixedAmount) ||
      (minFee !== null && !finiteNonNegative(minFee)) ||
      (maxFee !== null && !finiteNonNegative(maxFee)) ||
      (minFee !== null && maxFee !== null && maxFee < minFee) ||
      !Number.isInteger(priority) ||
      priority < 0 ||
      typeof raw?.enabled !== 'boolean'
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `Invalid platform fee tier at index ${index}`,
      });
    }
    ids.add(id);
    const candidate: PlatformFeeTier = {
      id,
      minLoanAmount,
      maxLoanAmount,
      percentageRate,
      fixedAmount,
      minFee,
      maxFee,
      enabled: raw.enabled,
      priority,
      version: old ? old.version : 1,
      createdAt: old?.createdAt ?? now,
      updatedAt: old?.updatedAt ?? now,
    };
    if (old && !sameTierTerms(old, candidate)) {
      candidate.version = old.version + 1;
      candidate.updatedAt = now;
    }
    return candidate;
  });

  const enabled = tiers.filter((tier) => tier.enabled);
  if (!enabled.length) {
    throw new AppException(ErrorCode.VALIDATION_ERROR, {
      message: 'At least one platform fee tier must be enabled',
    });
  }
  const ordered = [...enabled].sort(
    (a, b) => a.minLoanAmount - b.minLoanAmount,
  );
  for (let index = 1; index < ordered.length; index += 1) {
    const previousTier = ordered[index - 1];
    if (
      previousTier.maxLoanAmount === null ||
      ordered[index].minLoanAmount <= previousTier.maxLoanAmount
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Enabled platform fee tiers must not overlap',
      });
    }
  }
  const nextVersion = Number(previous?.policyVersion ?? 0) + 1;
  return { policyVersion: nextVersion, tiers };
}

export function quotePlatformFee(
  principal: number,
  policy: PlatformFeePolicy,
): PlatformFeeSnapshot {
  if (!Number.isSafeInteger(principal) || principal <= 0) {
    throw new AppException(ErrorCode.VALIDATION_ERROR, {
      message: 'Loan principal must be a positive integer amount',
    });
  }
  const matching = policy.tiers.filter(
    (tier) =>
      tier.enabled &&
      principal >= tier.minLoanAmount &&
      (tier.maxLoanAmount === null || principal <= tier.maxLoanAmount),
  );
  if (matching.length !== 1) {
    throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID, {
      message: matching.length
        ? 'Platform fee tiers overlap'
        : 'No enabled platform fee tier covers the loan amount',
    });
  }
  const tier = matching[0];
  const percentageAmount = Math.round(principal * tier.percentageRate);
  const raw = percentageAmount + tier.fixedAmount;
  const platformFee = Math.max(
    tier.minFee ?? 0,
    Math.min(tier.maxFee ?? Number.MAX_SAFE_INTEGER, raw),
  );
  if (platformFee >= principal) {
    throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID, {
      message: 'Platform fee must be lower than the loan principal',
    });
  }
  return {
    policyVersion: policy.policyVersion,
    tierId: tier.id,
    percentageRate: tier.percentageRate,
    percentageAmount,
    fixedAmount: tier.fixedAmount,
    minFee: tier.minFee,
    maxFee: tier.maxFee,
    platformFee,
    grossPrincipal: principal,
    netDisbursementAmount: principal - platformFee,
  };
}

export function snapshotFromRecord(
  value: any,
  principal: number,
): PlatformFeeSnapshot | null {
  const snapshot = value?.platformFeeSnapshot ?? value;
  const fee = Number(snapshot?.platformFee ?? snapshot?.platformFeeAmount);
  const gross = Number(snapshot?.grossPrincipal ?? principal);
  const net = Number(snapshot?.netDisbursementAmount ?? gross - fee);
  if (
    !Number.isFinite(fee) ||
    fee < 0 ||
    gross !== principal ||
    net !== gross - fee
  )
    return null;
  return {
    policyVersion: Number(
      snapshot.policyVersion ?? snapshot.platformFeePolicyVersion ?? 0,
    ),
    tierId: String(
      snapshot.tierId ?? snapshot.platformFeeTierId ?? 'legacy-snapshot',
    ),
    percentageRate: Number(
      snapshot.percentageRate ?? snapshot.platformFeePercentage ?? 0,
    ),
    percentageAmount: Number(snapshot.percentageAmount ?? 0),
    fixedAmount: Number(
      snapshot.fixedAmount ?? snapshot.platformFeeFixedAmount ?? 0,
    ),
    minFee:
      snapshot.minFee == null && snapshot.platformFeeMin == null
        ? null
        : Number(snapshot.minFee ?? snapshot.platformFeeMin),
    maxFee:
      snapshot.maxFee == null && snapshot.platformFeeMax == null
        ? null
        : Number(snapshot.maxFee ?? snapshot.platformFeeMax),
    platformFee: fee,
    grossPrincipal: gross,
    netDisbursementAmount: net,
  };
}
