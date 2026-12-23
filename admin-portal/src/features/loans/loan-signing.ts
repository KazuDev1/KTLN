import type { LoanReviewDetail, LoanReviewItem } from "./types";

export function hasApplicationConsent(loan: LoanReviewItem) {
  return loan.contractFlowVersion === 2
    ? Boolean(loan.applicationConsentAt)
    : loan.applicationSignatureStatus === "SIGNED";
}

export function canRetryDisbursement(loan: LoanReviewItem) {
  if (!loan.disbursement?.canRetry) return false;
  if (loan.contractFlowVersion !== 2) return true;
  // The list API deliberately skips expensive guard evaluation for retry rows.
  // The backend reruns all guards when handling a retry.
  return loan.status === "FUNDED" && loan.signingStatus === "SIGNED";
}

export function loanSigningState(loan: LoanReviewItem) {
  if (loan.status === "FUNDED" && loan.signingStatus === "PENDING") return "AWAITING_SIGNATURE";
  if (loan.status === "STOPPED" && loan.signingStatus === "DECLINED") return "SIGNING_DECLINED";
  if (loan.status === "STOPPED" && loan.signingStatus === "EXPIRED") return "SIGNING_EXPIRED";
  return null;
}

type TimelineEntry = { event: string; occurredAt: string; name?: string };

export function loanTimeline(loan: LoanReviewDetail): TimelineEntry[] {
  const entries: TimelineEntry[] = [...loan.timeline];
  if (loan.contractFlowVersion !== 2) return entries;
  const signing = loan.signing;
  if (signing) {
    entries.push({ event: "SIGNING_STARTED", occurredAt: signing.generatedAt });
    for (const signer of signing.signers) {
      if (signer.signedAt) {
        entries.push({ event: "PARTY_SIGNED", occurredAt: signer.signedAt, name: signer.displayName });
      }
      if (signer.declinedAt) {
        entries.push({ event: "PARTY_DECLINED", occurredAt: signer.declinedAt, name: signer.displayName });
      }
    }
    if (signing.cancelledAt) {
      entries.push({ event: signing.signingStatus === "EXPIRED" ? "SIGNING_EXPIRED" : "AGREEMENT_CANCELLED", occurredAt: signing.cancelledAt });
    }
  }
  if (loan.disbursement?.disbursedAt) {
    entries.push({ event: "DISBURSED", occurredAt: loan.disbursement.disbursedAt });
  }
  return entries.sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
}
