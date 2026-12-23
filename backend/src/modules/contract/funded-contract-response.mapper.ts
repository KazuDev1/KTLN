import type { Contract } from './schemas/contract.schema';

function publicAcceptance<
  T extends {
    signatureHash?: string | null;
    signatureObjectKey?: string | null;
  },
>(acceptance: T): Omit<T, 'signatureHash' | 'signatureObjectKey'> {
  const result = { ...acceptance };
  delete result.signatureHash;
  delete result.signatureObjectKey;
  return result;
}

export function toFundedContractResponse(contract: Contract) {
  const terms = (contract.termsSnapshot ?? {}) as Record<string, unknown>;
  const borrowerAcceptance = contract.borrowerAcceptance ?? null;
  const publicBorrowerAcceptance = borrowerAcceptance
    ? publicAcceptance(borrowerAcceptance)
    : null;
  const publicInvestorAcceptances = (
    contract.investorAcceptancesSnapshot ?? []
  ).map(publicAcceptance);
  const borrowerSignatureMethod = borrowerAcceptance
    ? borrowerAcceptance.verificationMethod === 'SMART_CA'
      ? 'SMART_CA'
      : 'HANDWRITTEN'
    : contract.signatureMethod;
  return {
    id: contract.id,
    contractNumber: contract.referenceCode ?? contract.id,
    loanId: contract.loanId,
    version: contract.version,
    amount: String(terms.amount ?? 0),
    termMonths: Number(terms.termMonths ?? 0),
    currency: String(terms.currency ?? 'VND'),
    status: contract.status,
    signatureMethod: borrowerSignatureMethod,
    signedAt: borrowerAcceptance?.signedAt ?? contract.signedAt ?? null,
    signedByUserId: borrowerAcceptance
      ? contract.userId
      : (contract.signedByUserId ?? contract.userId ?? null),
    documentHash: contract.documentHash,
    ...(contract.flowVersion === 2 && { receiptHash: contract.receiptHash }),
    finalizedAt: contract.finalizedAt ?? null,
    borrowerAcceptance: publicBorrowerAcceptance,
    investorAcceptances: publicInvestorAcceptances,
    createdAt: contract.createdAt,
  };
}
