import { createHash } from 'crypto';

export type InvestmentTransferAgreementInput = {
  transferId: string;
  exitRequestId: string;
  loanId: string;
  loanReferenceCode: string | null;
  investmentId: string;
  fromInvestorId: string;
  toInvestorId: string;
  principalTransferred: number;
  transferPrice: number;
  currency: string;
  effectiveAt: Date;
  sellerAcceptance: unknown;
  buyerAcceptance: unknown;
  paymentMovementId: string | null;
  payoutMovementId: string | null;
  accruedInterestHandling?: string;
  sellerWaiverAccepted?: boolean;
};

function acceptanceEvidence(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const evidence = value as Record<string, unknown>;
  return {
    acceptedAt:
      evidence.acceptedAt instanceof Date
        ? evidence.acceptedAt.toISOString()
        : (evidence.acceptedAt ?? null),
    securityMethod: evidence.securityMethod ?? null,
    termsHash: evidence.termsHash ?? null,
    termsVersion: evidence.termsVersion ?? null,
    verificationReference: evidence.verificationReference ?? null,
  };
}

/** Builds the immutable, auditable agreement snapshot stored with a transfer. */
export function buildInvestmentTransferAgreement(
  input: InvestmentTransferAgreementInput,
) {
  const payload = {
    agreementType: 'INVESTMENT_TRANSFER_AGREEMENT',
    agreementVersion: 'INVESTMENT_TRANSFER_MVP_V1',
    accruedInterestHandling: input.accruedInterestHandling ?? 'WAIVED_TO_BUYER',
    sellerAccruedInterestCompensation: 0,
    sellerWaiverAccepted: input.sellerWaiverAccepted === true,
    interestRule:
      'UNPAID_UNALLOCATED_INTEREST_INCLUDING_PRE_TRANSFER_ACCRUAL_PASSES_TO_BUYER',
    sellerEntitlementBeforeCutoff:
      'PERSISTED_HISTORICAL_ALLOCATIONS_REMAIN_PAYABLE_TO_SELLER',
    buyerEntitlementAfterCutoff:
      'PRINCIPAL_AND_ENTIRE_INTEREST_OF_NEW_ALLOCATIONS',
    borrowerObligationChanged: false,
    currency: input.currency,
    effectiveAt: input.effectiveAt.toISOString(),
    exitRequestId: input.exitRequestId,
    fromInvestorId: input.fromInvestorId,
    futureRepaymentOwnerInvestorId: input.toInvestorId,
    historicalPayoutOwnerInvestorId: input.fromInvestorId,
    investmentId: input.investmentId,
    loanId: input.loanId,
    loanReferenceCode: input.loanReferenceCode,
    parties: {
      buyerInvestorId: input.toInvestorId,
      sellerInvestorId: input.fromInvestorId,
    },
    paymentMovementId: input.paymentMovementId,
    payoutMovementId: input.payoutMovementId,
    principalTransferred: input.principalTransferred,
    rightsTransferred: [
      'FUTURE_PRINCIPAL_REPAYMENTS',
      'FUTURE_INTEREST_ENTITLEMENT',
    ],
    sellerAcceptance: acceptanceEvidence(input.sellerAcceptance),
    toInvestorId: input.toInvestorId,
    transferId: input.transferId,
    transferPrice: input.transferPrice,
    buyerAcceptance: acceptanceEvidence(input.buyerAcceptance),
  };
  const agreementHash = createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');
  return { ...payload, agreementHash };
}
