export interface CreateIdentityUserInput {
  fullName: string;
  password: string;
  phoneNumber: string;
  roles: string[];
}

export interface IdentityUser {
  id: string;
  phoneNumber: string;
}

export interface IdentityTokenSet {
  accessToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
  refreshToken: string;
  subject: string;
  tokenType: string;
}

export interface IdentityProviderClient {
  authenticateUser(input: {
    password: string;
    phoneNumber: string;
  }): Promise<IdentityTokenSet | null>;
  createUser(input: CreateIdentityUserInput): Promise<IdentityUser>;
  disableUser(userId: string): Promise<void>;
  findUserByPhone(phoneNumber: string): Promise<IdentityUser | null>;
  logout(refreshToken: string): Promise<void>;
  logoutAllSessions(userId: string): Promise<void>;
  refreshUserToken(refreshToken: string): Promise<IdentityTokenSet | null>;
  resetPassword(userId: string, password: string): Promise<void>;
}

export interface CreateFineractClientInput {
  dateOfBirth?: Date;
  externalId: string;
  fullName: string;
  phoneNumber: string;
  submittedOnDate?: string;
}

export interface FineractClient {
  activationDate?: number[] | Date | null;
  activatedAt?: Date | null;
  accountNo?: string;
  externalId?: string;
  id: string;
  officeId?: number | null;
  status?: string | null;
  phoneNumber?: string;
}

export interface FineractLoanProduct {
  id: number;
  name: string;
  shortName: string;
  description?: string;
  currency: {
    code: string;
    name: string;
    decimalPlaces: number;
    inMultiplesOf?: number;
  };
  digitsAfterDecimal?: number;
  inMultiplesOf?: number;
  principal: number;
  minPrincipal?: number;
  maxPrincipal?: number;
  numberOfRepayments: number;
  minNumberOfRepayments?: number;
  maxNumberOfRepayments?: number;
  repaymentEvery: number;
  repaymentFrequencyType: {
    id: number;
    code: string;
    value: string;
  };
  interestRatePerPeriod: number;
  minInterestRatePerPeriod: number;
  maxInterestRatePerPeriod: number;
  interestRateFrequencyType: {
    id: number;
    code: string;
    value: string;
  };
  interestCalculationPeriodType?: {
    id: number;
    code: string;
    value: string;
  };
  amortizationType: {
    id: number;
    code: string;
    value: string;
  };
  interestType: {
    id: number;
    code: string;
    value: string;
  };
  transactionProcessingStrategyCode?: string;
  charges?: FineractLoanProductCharge[];
  status: string;
}

export interface FineractLoanProductCharge {
  id: number;
  name?: string;
  amount?: number;
  amountOrPercentage?: number;
  currency?: { code?: string };
  penalty?: boolean;
  chargeTimeType?: { id?: number; code?: string; value?: string };
  chargeCalculationType?: { id?: number; code?: string; value?: string };
  chargePaymentMode?: { id?: number; code?: string; value?: string };
}

export interface FineractSavingsProduct {
  id: string;
  name: string;
  shortName?: string;
  currencyCode?: string;
  active?: boolean;
}

export interface FineractSavingsAccount {
  id: string;
  productId: string;
  clientId?: string;
  accountNo?: string | null;
  status?: string | null;
  active?: boolean;
  currencyCode?: string | null;
  balance?: number;
  availableBalance?: number;
}

export interface FineractSavingsTransferInput {
  fromSavingsAccountId: string;
  toSavingsAccountId: string;
  fromClientId: string;
  toClientId: string;
  amount: number;
  transactionDate: string;
  externalReference: string;
}

export interface FineractSavingsTransferResult {
  providerReference?: string;
  transactionId?: string;
}

export interface FineractCharge {
  id: string;
  name?: string;
  amount?: number;
  currencyCode?: string;
  active?: boolean;
  penalty?: boolean;
  chargeAppliesTo?: string;
  chargeTimeType?: string;
  chargeCalculationType?: string;
}

export interface FineractLoanSchedulePeriod {
  period?: number;
  dueDate?: number[];
  principalDue?: number;
  interestDue?: number;
  feeChargesDue?: number;
  penaltyChargesDue?: number;
  totalDueForPeriod?: number;
  totalOutstandingForPeriod?: number;
  principalPaid?: number;
  interestPaid?: number;
  feeChargesPaid?: number;
  penaltyChargesPaid?: number;
}

export interface FineractLoanTransaction {
  id?: number | string;
  transactionId?: number | string;
  resourceId?: number | string;
  loanId?: number | string;
  type?: string;
  amount?: number;
  principalPortion?: number;
  interestPortion?: number;
  feeChargesPortion?: number;
  penaltyChargesPortion?: number;
  principalPaid?: number;
  interestPaid?: number;
  feeChargesPaid?: number;
  penaltyChargesPaid?: number;
  externalId?: string;
  transactionDate?: number[] | string;
}

export interface FineractLoanCharge {
  id: string;
  chargeId: string;
  externalId?: string;
  amount: number;
  amountPaid: number;
  amountOutstanding: number;
  dueDate?: number[] | string;
  penalty: boolean;
  /** Repayment period reported/verified by the provider after posting. */
  installmentNumber?: number;
}

export interface FineractLoanSchedule {
  totalPrincipalExpected?: number;
  totalInterestCharged?: number;
  totalFeeChargesCharged?: number;
  totalFeeChargesDue?: number;
  totalRepaymentExpected?: number;
  periods?: FineractLoanSchedulePeriod[];
}

export interface FineractLoanRescheduleInput {
  loanId: string;
  submittedOnDate: string;
  rescheduleFromDate: string;
  adjustedDueDate: string;
  extraTerms: number;
  recalculateInterest: boolean;
  rescheduleReasonId: number;
  rescheduleReasonComment: string;
  correlationKey: string;
  proposedSchedule?: Array<{
    installmentNumber: number;
    dueDate: string;
    principal: number;
    interest: number;
    total: number;
  }>;
}

export interface FineractClientApi {
  createLoanReschedule(
    input: FineractLoanRescheduleInput,
  ): Promise<{ resourceId: string }>;
  getLoanReschedule(requestId: string): Promise<any>;
  previewLoanReschedule(requestId: string): Promise<any>;
  approveLoanReschedule(
    requestId: string,
    approvedOnDate: string,
  ): Promise<any>;
  rejectLoanReschedule(requestId: string, rejectedOnDate: string): Promise<any>;
  calculateLoanSchedule(input: any): Promise<FineractLoanSchedule>;
  activateClient(
    clientId: string,
    activationDate?: string,
  ): Promise<FineractClient>;
  createSavingsAccount(input: {
    clientId: string;
    productId: string;
    initialBalance?: number;
  }): Promise<FineractSavingsAccount>;
  approveSavingsAccount(accountId: string): Promise<FineractSavingsAccount>;
  activateSavingsAccount(accountId: string): Promise<FineractSavingsAccount>;
  transferSavingsFunds(
    input: FineractSavingsTransferInput,
  ): Promise<FineractSavingsTransferResult>;
  findSavingsTransfer(
    input: Pick<
      FineractSavingsTransferInput,
      | 'fromSavingsAccountId'
      | 'toSavingsAccountId'
      | 'amount'
      | 'externalReference'
    >,
  ): Promise<FineractSavingsTransferResult | null>;
  getSavingsAccount(accountId: string): Promise<FineractSavingsAccount | null>;
  createClient(input: CreateFineractClientInput): Promise<FineractClient>;
  getClientById(clientId: string): Promise<FineractClient | null>;
  findClientByExternalId(externalId: string): Promise<FineractClient | null>;
  findClientByPhoneNumber(phoneNumber: string): Promise<FineractClient | null>;
  verifySavingsAccountOwnership(
    clientId: string,
    accountId: string,
  ): Promise<boolean>;
  findSavingsAccount(
    clientId: string,
    productId: string,
  ): Promise<FineractSavingsAccount | null>;
  listSavingsProducts(options?: {
    signal?: AbortSignal;
  }): Promise<FineractSavingsProduct[]>;
  listSavingsAccounts(): Promise<FineractSavingsAccount[]>;
  listLoanProducts(options?: {
    signal?: AbortSignal;
  }): Promise<FineractLoanProduct[]>;
  listCharges(): Promise<FineractCharge[]>;
  createLoan(
    input: any,
  ): Promise<{ loanId: number; loanAccountNo: string; resourceId?: number }>;
  findLoanByExternalId(externalId: string): Promise<{
    id: number;
    accountNo: string;
    status: any;
    principal?: number;
    timeline?: any;
    summary?: {
      principalOutstanding?: number;
      interestOutstanding?: number;
      feeChargesOutstanding?: number;
      penaltyChargesOutstanding?: number;
      totalOutstanding?: number;
      daysInArrears?: number;
    };
    repaymentSchedule?: FineractLoanSchedule;
  } | null>;
  getLoan(
    loanId: string,
    options?: { signal?: AbortSignal },
  ): Promise<{
    id: number;
    accountNo: string;
    status: any;
    principal?: number;
    timeline?: any;
    summary?: {
      principalOutstanding?: number;
      interestOutstanding?: number;
      feeChargesOutstanding?: number;
      penaltyChargesOutstanding?: number;
      totalOutstanding?: number;
      daysInArrears?: number;
    };
    repaymentSchedule?: FineractLoanSchedule;
  } | null>;
  approveLoan(
    loanId: string,
    input: {
      approvedOnDate: string;
      approvedLoanAmount: number;
      expectedDisbursementDate: string;
    },
  ): Promise<any>;
  disburseLoan(
    loanId: string,
    input: {
      actualDisbursementDate: string;
      transactionAmount: number;
      externalId?: string;
    },
  ): Promise<any>;
  repayLoan(
    loanId: string,
    input: {
      transactionDate: string;
      transactionAmount: number;
      externalId?: string;
    },
  ): Promise<any>;
  getLoanForeclosureTemplate(
    loanId: string,
    input: { transactionDate: string },
  ): Promise<any>;
  forecloseLoan(
    loanId: string,
    input: { transactionDate: string; externalId?: string },
  ): Promise<any>;
  listLoanTransactions(loanId: string): Promise<FineractLoanTransaction[]>;
  listLoanCharges(loanId: string): Promise<FineractLoanCharge[]>;
  createLoanCharge(
    loanId: string,
    input: {
      chargeId: string;
      amount: number;
      dueDate: string;
      externalId: string;
      expectedInstallmentNumber?: number;
    },
  ): Promise<FineractLoanCharge>;
}

export interface ExtractedEkycData {
  citizenId: string | null;
  dateOfBirth: Date | null;
  fullName: string | null;
  gender: string | null;
  expiryDate?: Date | null;
  issueDate: Date | null;
  issuePlace: string | null;
  nationality: string | null;
  permanentAddress: string | null;
}

export interface EkycProviderClient {
  extractDocumentData(input: {
    backDocumentReference: string;
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<ExtractedEkycData>;
  extractFrontDocumentData(input: {
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<Partial<ExtractedEkycData>>;
  extractBackDocumentData(input: {
    backDocumentReference: string;
    providerSessionId: string;
  }): Promise<Partial<ExtractedEkycData>>;
  submitLiveness(input: {
    frontDocumentReference: string;
    providerSessionId: string;
    selfieReference: string;
    selfieReferences?: string[];
  }): Promise<{
    faceMatchScore: number;
    faceMatched: boolean;
    failureReason?: string;
    livenessPassed: boolean;
    passed: boolean;
    failedImageIndices?: number[];
  }>;
}

export type SmartCaTransactionStatus =
  | 'CREATED'
  | 'PENDING_USER_CONFIRMATION'
  | 'SIGNED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export type SmartCaProviderName = 'VNPT_SMART_CA' | 'VNPT_SMART_CA_MOCK';
export type SmartCaEnvironment = 'MOCK' | 'DEVELOPMENT' | 'PRODUCTION';

export interface SmartCaSigningTransactionInput {
  action: 'LOAN_APPLICATION_SIGN' | 'INVESTMENT_SIGN' | 'LOAN_FUNDED_SIGN';
  borrowerId: string;
  contractHash: string;
  contractId: string;
  contractVersion: number;
  loanId: string;
  accessToken?: string;
  credentialId?: string;
  refTranId?: string;
  notifyUrl?: string;
  description?: string;
  documents?: Array<{ name: string; dataBase64: string }>;
}

export interface SmartCaSigningTransactionResult {
  certificateEnvironment: SmartCaEnvironment;
  certificateIssuer?: string | null;
  certificateSerial?: string | null;
  certificateStatus?: 'NOT_AVAILABLE_IN_MOCK' | 'PROVIDER_ISSUED' | null;
  certificateSubject?: string | null;
  environment: SmartCaEnvironment;
  expiresAt: Date;
  provider: SmartCaProviderName;
  providerTransactionId: string;
  credentialId?: string | null;
  providerStatus?: number | null;
  providerStatusDescription?: string | null;
  signedDocumentBase64?: string | null;
  signedDocumentUrl?: string | null;
  signedDocumentSignaturePresent?: boolean;
  refTranId?: string | null;
  signatureValueReference?: string | null;
  signedAt?: Date | null;
  status: SmartCaTransactionStatus;
}

export interface SmartCaSigningProvider {
  readonly environment: SmartCaEnvironment;
  readonly name: SmartCaProviderName;
  checkCertificate?(
    userId: string,
    requestId: string,
  ): Promise<{
    provider: SmartCaProviderName;
    environment: SmartCaEnvironment;
    available: boolean;
    certificates: {
      serialNumber: string;
      validFrom: string | null;
      validTo: string | null;
    }[];
    signingReadiness: string;
    blocker: string;
  }>;
  cancelSigningTransaction?(
    providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult>;
  confirmSigningTransaction?(
    providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult>;
  createSigningTransaction(
    input: SmartCaSigningTransactionInput,
  ): Promise<SmartCaSigningTransactionResult>;
  getSigningTransaction(
    providerTransactionId: string,
    accessToken?: string,
  ): Promise<SmartCaSigningTransactionResult>;
}

export const IDENTITY_PROVIDER = Symbol('IDENTITY_PROVIDER');
export const FINERACT_CLIENT = Symbol('FINERACT_CLIENT');
export const EKYC_PROVIDER = Symbol('EKYC_PROVIDER');
export const SMART_CA_SIGNING_PROVIDER = Symbol('SMART_CA_SIGNING_PROVIDER');
