import type { ContractSigning } from "./types";

export function remainingMinutes(deadlineAt: string, now: number) {
  const deadline = Date.parse(deadlineAt);
  if (!Number.isFinite(deadline)) return null;
  return Math.max(0, Math.ceil((deadline - now) / 60_000));
}

export function canRemind(signing: ContractSigning, now: number) {
  return (
    signing.status === "PENDING" &&
    signing.signingStatus === "PENDING" &&
    signing.signedCount < signing.totalCount &&
    (remainingMinutes(signing.deadlineAt, now) ?? 0) > 0 &&
    signing.signers.some((signer) => signer.status === "PENDING" || signer.status === "SIGNING")
  );
}
