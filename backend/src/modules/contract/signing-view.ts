import type { Contract } from './schemas/contract.schema';
export type SigningSource = Pick<
  Contract,
  | 'flowVersion'
  | 'id'
  | 'loanId'
  | 'referenceCode'
  | 'version'
  | 'documentHash'
  | 'receiptHash'
  | 'status'
  | 'signingStatus'
  | 'termsSnapshot'
  | 'generatedAt'
  | 'deadlineAt'
  | 'cancelledAt'
  | 'signers'
>;

export function signingView(c: SigningSource, userId?: string) {
  if (c.flowVersion !== 2) return null;
  return {
    contractId: c.id,
    loanId: c.loanId,
    referenceCode: c.referenceCode ?? c.id,
    version: c.version,
    documentHash: c.documentHash,
    receiptHash: c.receiptHash,
    status: c.status,
    signingStatus: c.signingStatus,
    amount: Number(c.termsSnapshot.amount),
    termMonths: Number(c.termsSnapshot.termMonths),
    annualInterestRate: Number(c.termsSnapshot.annualInterestRate),
    generatedAt: c.generatedAt,
    deadlineAt: c.deadlineAt,
    cancelledAt: c.cancelledAt,
    signedCount: c.signers.filter((x) => x.status === 'SIGNED').length,
    totalCount: c.signers.length,
    mySignerId: c.signers.find((x) => x.userId === userId)?.id ?? null,
    signers: c.signers.map(
      ({
        id,
        displayName,
        role,
        amount,
        status,
        signatureMethod,
        signedAt,
        declinedAt,
      }) => ({
        id,
        displayName,
        role,
        amount,
        status,
        signatureMethod,
        signedAt,
        declinedAt,
      }),
    ),
  };
}
