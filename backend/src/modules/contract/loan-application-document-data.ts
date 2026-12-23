/**
 * Canonical, renderer-neutral data model for the loan application dossier.
 * Renderers must consume this snapshot and must not query Mongo/Fineract.
 */
export type LoanApplicationDocumentData = {
  contractId: string;
  loanId: string;
  version: number;
  generatedAt: Date;
  borrower: {
    borrowerId: string;
    fullName: string;
    dateOfBirth: string | null;
    citizenIdMasked: string | null;
    phoneNumber: string | null;
    email: string | null;
    address: string | null;
    ekycStatus: string | null;
  };
  loan: {
    productId: number | null;
    productName: string | null;
    productShortName: string | null;
    purposeCategory: string | null;
    purpose: string;
    amount: number;
    currency: string;
    termMonths: number;
    requestedInterestRatePerPeriod: number | null;
    annualInterestRate: number;
    interestCalculationMethod: string | null;
    amortizationType: string | null;
    interestType: string | null;
    expectedDisbursementDate: string | null;
    installmentCount: number;
  };
  repaymentSummary: {
    earlySettlementPolicy?:
      | import('@modules/loan/early-settlement.policy').EarlySettlementPolicy
      | null;
    principal: number;
    grossPrincipal?: number;
    netDisbursementAmount?: number;
    totalInterest: number;
    platformFee: number;
    totalFees: number;
    totalCost: number;
    totalRepayment: number;
  };
  repaymentSchedule: Array<{
    installmentNumber: number;
    dueDate: string | null;
    principal: number;
    interest: number;
    fee: number;
    total: number;
  }>;
  supportingDocuments: Array<{
    originalFileName: string;
    mimeType: string;
    uploadedAt: string | null;
  }>;
  signature: {
    status: 'PENDING' | 'ACTIVE';
    method: 'HANDWRITTEN' | 'SMART_CA' | null;
    /** Resolved only at render time from private object storage. */
    signatureImage?: Buffer | null;
    signer: string | null;
    signedAt: string | null;
    transactionReference: string | null;
    environment: string | null;
    certificateStatus: string | null;
  };
  parties?: Array<{
    displayName: string;
    amount: number;
    role: 'BORROWER' | 'INVESTOR';
    signedAt?: string;
    method?: string;
    image?: Buffer;
    id: string;
  }>;
  /** Present only on the immutable post-funding agreement snapshot. */
  finalAgreement?: {
    finalizedAt: string;
    borrowerAcceptance: {
      signatureId: string;
      sourceDocumentId: string;
      sourceDocumentVersion: number;
      sourceDocumentHash: string;
      signedAt: string;
      verificationMethod: string | null;
      verificationReference: string | null;
    };
    lenders: Array<{
      acceptanceId: string;
      investmentId: string;
      investorId: string;
      displayName: string;
      amount: number;
      currency: string;
      acceptedAt: string;
      verificationMethod: string;
      verificationReference: string | null;
      signatureMethod?:
        'HANDWRITTEN' | 'SMART_CA' | 'AUTO_INVEST_MANDATE' | null;
      signatureImage?: Buffer | null;
    }>;
  };
  integrity: {
    documentHash: string | null;
    hashAlgorithm: 'SHA-256';
    previewFingerprint: string;
  };
};

export type LoanApplicationDocumentContext = {
  identity: Pick<
    LoanApplicationDocumentData['borrower'],
    'fullName' | 'dateOfBirth' | 'citizenIdMasked' | 'phoneNumber'
  >;
  borrowerId: string;
  email: string | null;
  address: string | null;
  ekycStatus: string | null;
  loan: LoanApplicationDocumentData['loan'];
  repaymentSummary: LoanApplicationDocumentData['repaymentSummary'];
  previewFingerprint: string;
  repaymentSchedule: LoanApplicationDocumentData['repaymentSchedule'];
  supportingDocuments: LoanApplicationDocumentData['supportingDocuments'];
};

export function buildLoanApplicationDocumentData(
  context: LoanApplicationDocumentContext,
  document: Pick<
    LoanApplicationDocumentData,
    'contractId' | 'loanId' | 'version' | 'generatedAt'
  >,
): LoanApplicationDocumentData {
  return {
    contractId: document.contractId,
    loanId: document.loanId,
    version: document.version,
    generatedAt: document.generatedAt,
    borrower: {
      borrowerId: context.borrowerId,
      fullName: context.identity.fullName,
      dateOfBirth: context.identity.dateOfBirth,
      citizenIdMasked: context.identity.citizenIdMasked,
      phoneNumber: context.identity.phoneNumber,
      email: context.email,
      address: context.address,
      ekycStatus: context.ekycStatus,
    },
    loan: context.loan,
    repaymentSummary: context.repaymentSummary,
    repaymentSchedule: context.repaymentSchedule,
    supportingDocuments: context.supportingDocuments,
    signature: {
      status: 'PENDING',
      method: null,
      signatureImage: null,
      signer: null,
      signedAt: null,
      transactionReference: null,
      environment: null,
      certificateStatus: null,
    },
    integrity: {
      documentHash: null,
      hashAlgorithm: 'SHA-256',
      previewFingerprint: context.previewFingerprint,
    },
  };
}
