import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

export type EarlySettlementPolicy = {
  policyVersion: number;
  enabled: boolean;
  /** Ranges are (minRatio, maxRatio], with zero included in the first range. */
  tiers: { minRatio: number; maxRatio: number; rate: number }[];
  investorSharePercent: number;
  platformSharePercent: number;
};
export type EarlySettlementPolicySnapshot = EarlySettlementPolicy & {
  snapshotAt: string;
};

export const DEFAULT_EARLY_SETTLEMENT_POLICY: EarlySettlementPolicy = {
  policyVersion: 1,
  enabled: true,
  tiers: [
    { minRatio: 0, maxRatio: 0.25, rate: 0.01 },
    { minRatio: 0.25, maxRatio: 0.5, rate: 0.02 },
    { minRatio: 0.5, maxRatio: 0.75, rate: 0.03 },
    { minRatio: 0.75, maxRatio: 1, rate: 0.05 },
  ],
  investorSharePercent: 100,
  platformSharePercent: 0,
};

export function normalizeEarlySettlementPolicy(
  input: Record<string, unknown>,
  previousVersion = 0,
): EarlySettlementPolicy {
  const invalid = () => {
    throw new AppException(ErrorCode.VALIDATION_ERROR, {
      message:
        'Chính sách tất toán sớm không hợp lệ: các khoảng phải phủ 0–100%, không chồng lấn; tổng phân bổ phải bằng 100%.',
    });
  };
  if (
    typeof input.enabled !== 'boolean' ||
    !Array.isArray(input.tiers) ||
    !input.tiers.length
  )
    invalid();
  const tiers = (input.tiers as EarlySettlementPolicy['tiers'])
    .map((tier) => ({ ...tier }))
    .sort((a, b) => a.minRatio - b.minRatio);
  let end = 0;
  for (const tier of tiers) {
    if (
      ![tier.minRatio, tier.maxRatio, tier.rate].every(
        (v) => typeof v === 'number' && Number.isFinite(v),
      ) ||
      tier.minRatio !== end ||
      tier.maxRatio <= tier.minRatio ||
      tier.maxRatio > 1 ||
      tier.rate < 0 ||
      tier.rate > 1
    )
      invalid();
    end = tier.maxRatio;
  }
  const investor = input.investorSharePercent as number;
  const platform = input.platformSharePercent as number;
  if (
    end !== 1 ||
    ![investor, platform].every(
      (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100,
    ) ||
    Math.abs(investor + platform - 100) > 1e-9
  )
    invalid();
  return {
    policyVersion: previousVersion + 1,
    enabled: input.enabled as boolean,
    tiers,
    investorSharePercent: investor,
    platformSharePercent: platform,
  };
}

/** Calendar dates already normalized by the loan's provider date parser. */
export function quoteEarlySettlementFee(
  principal: number,
  start: Date | null,
  maturity: Date | null,
  cutoff: Date,
  snapshot?: EarlySettlementPolicySnapshot | null,
) {
  const day = (date: Date) =>
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const totalTermDays =
    start && maturity ? (day(maturity) - day(start)) / 86_400_000 : 0;
  const remainingDays = maturity
    ? Math.max(0, (day(maturity) - day(cutoff)) / 86_400_000)
    : 0;
  if (
    snapshot &&
    (!(totalTermDays > 0) ||
      !Number.isFinite(totalTermDays) ||
      !Number.isFinite(remainingDays))
  ) {
    throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE, {
      message:
        'Thiếu ngày bắt đầu hoặc đáo hạn chính thức để tính phí tất toán.',
    });
  }
  const remainingTermRatio =
    totalTermDays > 0 ? Math.min(1, remainingDays / totalTermDays) : 0;
  const tier = snapshot?.tiers.find(
    (item) =>
      remainingTermRatio > item.minRatio && remainingTermRatio <= item.maxRatio,
  );
  const earlySettlementRate =
    snapshot?.enabled && remainingDays > 0 ? (tier?.rate ?? 0) : 0;
  const earlySettlementFee = Math.round(principal * earlySettlementRate);
  if (!Number.isSafeInteger(earlySettlementFee))
    throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
  const investorShare = Math.round(
    (earlySettlementFee * (snapshot?.investorSharePercent ?? 100)) / 100,
  );
  return {
    earlySettlementRate,
    earlySettlementFee,
    remainingDays,
    totalTermDays,
    remainingTermRatio,
    investorEarlySettlementPool: investorShare,
    platformEarlySettlementShare: earlySettlementFee - investorShare,
    policyVersion: snapshot?.policyVersion ?? null,
    policySource: snapshot
      ? ('LOAN_SNAPSHOT' as const)
      : ('LEGACY_NO_SNAPSHOT' as const),
  };
}

/** Largest remainder allocation. Equal remainders use stable investment IDs. */
export function allocateEarlySettlementPool(
  pool: bigint,
  owners: { id: string; outstanding: bigint }[],
): Map<string, bigint> {
  const total = owners.reduce((sum, owner) => sum + owner.outstanding, 0n);
  if (
    pool < 0n ||
    owners.some((owner) => owner.outstanding < 0n) ||
    (pool > 0n && total <= 0n)
  ) {
    throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
  }
  const rows = owners.map((owner) => ({
    id: owner.id,
    amount: total > 0n ? (pool * owner.outstanding) / total : 0n,
    remainder: total > 0n ? (pool * owner.outstanding) % total : 0n,
  }));
  let residual = pool - rows.reduce((sum, row) => sum + row.amount, 0n);
  rows.sort((a, b) =>
    a.remainder === b.remainder
      ? a.id.localeCompare(b.id)
      : a.remainder > b.remainder
        ? -1
        : 1,
  );
  for (const row of rows) {
    if (residual <= 0n) break;
    row.amount += 1n;
    residual -= 1n;
  }
  return new Map(rows.map((row) => [row.id, row.amount]));
}
