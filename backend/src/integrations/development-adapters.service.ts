import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  CreateFineractClientInput,
  CreateIdentityUserInput,
  FineractClient,
  FineractClientApi,
  FineractCharge,
  FineractLoanCharge,
  FineractLoanProduct,
  FineractLoanProductCharge,
  FineractLoanTransaction,
  FineractSavingsAccount,
  FineractSavingsProduct,
  FineractSavingsTransferInput,
  FineractSavingsTransferResult,
  IdentityProviderClient,
  IdentityTokenSet,
  IdentityUser,
} from './integration.types';

@Injectable()
export class DevelopmentIdentityProviderClient implements IdentityProviderClient {
  private readonly usersByPhone = new Map<string, IdentityUser>();

  authenticateUser(): Promise<IdentityTokenSet | null> {
    // Development credentials are verified by AuthService, never here.
    return Promise.resolve(null);
  }

  createUser(input: CreateIdentityUserInput): Promise<IdentityUser> {
    const existing = this.usersByPhone.get(input.phoneNumber);
    if (existing) {
      return Promise.resolve(existing);
    }

    const user = {
      id: `dev-keycloak-${randomUUID()}`,
      phoneNumber: input.phoneNumber,
    };
    this.usersByPhone.set(input.phoneNumber, user);
    return Promise.resolve(user);
  }

  disableUser(userId: string): Promise<void> {
    void userId;
    return Promise.resolve();
  }

  findUserByPhone(phoneNumber: string): Promise<IdentityUser | null> {
    return Promise.resolve(this.usersByPhone.get(phoneNumber) ?? null);
  }

  logout(): Promise<void> {
    return Promise.resolve();
  }

  logoutAllSessions(): Promise<void> {
    return Promise.resolve();
  }

  refreshUserToken(): Promise<IdentityTokenSet | null> {
    return Promise.resolve(null);
  }

  resetPassword(): Promise<void> {
    return Promise.resolve();
  }
}

const DEVELOPMENT_LOAN_PRODUCT_CHARGE: FineractLoanProductCharge = {
  id: 1,
  name: 'P2P Platform Service Fee',
  amount: 1,
  currency: { code: 'VND' },
  penalty: false,
  chargeTimeType: {
    id: 1,
    code: 'chargeTimeType.disbursement',
    value: 'Disbursement',
  },
  chargeCalculationType: {
    id: 2,
    code: 'chargeCalculationType.percent.of.amount',
    value: 'Percentage of amount',
  },
  chargePaymentMode: { id: 0, code: 'chargepaymentmode.regular' },
};

const DEVELOPMENT_LOAN_AMOUNT_STEP = 100_000;

const DEVELOPMENT_LOAN_PRODUCT_DEFINITIONS = [
  {
    id: 1,
    name: 'P2P Consumer Loan',
    shortName: 'P2PC',
    description: 'Flexible personal consumer loan for P2P lending',
    principal: 20_000_000,
    minPrincipal: 1_000_000,
    maxPrincipal: 100_000_000,
    numberOfRepayments: 12,
    minNumberOfRepayments: 3,
    maxNumberOfRepayments: 36,
    interestRatePerPeriod: 1.5,
    minInterestRatePerPeriod: 0.5,
    maxInterestRatePerPeriod: 3.0,
  },
  {
    id: 2,
    name: 'P2P Salary Loan',
    shortName: 'P2PS',
    description: 'Unsecured salary-based personal loan',
    principal: 30_000_000,
    minPrincipal: 5_000_000,
    maxPrincipal: 200_000_000,
    numberOfRepayments: 12,
    minNumberOfRepayments: 3,
    maxNumberOfRepayments: 60,
    interestRatePerPeriod: 1.2,
    minInterestRatePerPeriod: 0.4,
    maxInterestRatePerPeriod: 2.5,
  },
  {
    id: 3,
    name: 'P2P Home Loan',
    shortName: 'P2PH',
    description: 'Long-term housing purchase, construction, or renovation loan',
    principal: 300_000_000,
    minPrincipal: 50_000_000,
    maxPrincipal: 1_000_000_000,
    numberOfRepayments: 60,
    minNumberOfRepayments: 12,
    maxNumberOfRepayments: 120,
    interestRatePerPeriod: 0.7,
    minInterestRatePerPeriod: 0.4,
    maxInterestRatePerPeriod: 1.2,
  },
  {
    id: 4,
    name: 'P2P Auto Loan',
    shortName: 'P2PA',
    description: 'Vehicle purchase financing',
    principal: 300_000_000,
    minPrincipal: 50_000_000,
    maxPrincipal: 1_500_000_000,
    numberOfRepayments: 36,
    minNumberOfRepayments: 6,
    maxNumberOfRepayments: 84,
    interestRatePerPeriod: 0.8,
    minInterestRatePerPeriod: 0.5,
    maxInterestRatePerPeriod: 1.5,
  },
  {
    id: 5,
    name: 'P2P Business Loan',
    shortName: 'P2PB',
    description: 'Small business financing via P2P marketplace',
    principal: 100_000_000,
    minPrincipal: 20_000_000,
    maxPrincipal: 500_000_000,
    numberOfRepayments: 12,
    minNumberOfRepayments: 6,
    maxNumberOfRepayments: 60,
    interestRatePerPeriod: 2.0,
    minInterestRatePerPeriod: 0.8,
    maxInterestRatePerPeriod: 3.0,
  },
] as const;

function createDevelopmentLoanProduct(
  definition: (typeof DEVELOPMENT_LOAN_PRODUCT_DEFINITIONS)[number],
): FineractLoanProduct {
  return {
    ...definition,
    currency: {
      code: 'VND',
      name: 'Vietnamese Dong',
      decimalPlaces: 0,
      inMultiplesOf: DEVELOPMENT_LOAN_AMOUNT_STEP,
    },
    digitsAfterDecimal: 0,
    inMultiplesOf: DEVELOPMENT_LOAN_AMOUNT_STEP,
    repaymentEvery: 1,
    repaymentFrequencyType: {
      id: 2,
      code: 'repaymentFrequency.periodMonths',
      value: 'Months',
    },
    interestRateFrequencyType: {
      id: 2,
      code: 'interestRateFrequency.periodMonths',
      value: 'Per Month',
    },
    amortizationType: {
      id: 0,
      code: 'amortizationType.equal.principal',
      value: 'Equal principal',
    },
    interestType: {
      id: 0,
      code: 'interestType.declining.balance',
      value: 'Declining Balance',
    },
    interestCalculationPeriodType: {
      id: 1,
      code: 'interestCalculationPeriodType.same.as.repayment.period',
      value: 'Same as repayment period',
    },
    transactionProcessingStrategyCode: 'mifos-standard-strategy',
    charges: [
      {
        ...DEVELOPMENT_LOAN_PRODUCT_CHARGE,
        currency: { ...DEVELOPMENT_LOAN_PRODUCT_CHARGE.currency },
        chargeTimeType: { ...DEVELOPMENT_LOAN_PRODUCT_CHARGE.chargeTimeType },
        chargeCalculationType: {
          ...DEVELOPMENT_LOAN_PRODUCT_CHARGE.chargeCalculationType,
        },
        chargePaymentMode: {
          ...DEVELOPMENT_LOAN_PRODUCT_CHARGE.chargePaymentMode,
        },
      },
    ],
    status: 'loanProduct.active',
  };
}

@Injectable()
export class DevelopmentFineractClient implements FineractClientApi {
  private readonly clients = new Map<string, FineractClient>();
  private readonly savingsAccounts = new Map<string, FineractSavingsAccount>();
  private readonly savingsProducts: FineractSavingsProduct[] = [
    {
      active: true,
      currencyCode: 'VND',
      id: 'dev-hdbp-vnd',
      name: 'HD Bank Payment Account',
      shortName: 'HDBP',
    },
  ];
  private readonly transfers = new Map<string, FineractSavingsTransferResult>();

  constructor(@Optional() private readonly config?: ConfigService) {
    this.savingsAccounts.set('settlement:dev-hdbp-vnd', {
      accountNo: 'DEV-SETTLEMENT',
      active: true,
      availableBalance: 0,
      balance: 0,
      clientId: 'dev-settlement-client',
      currencyCode: 'VND',
      id: 'dev-settlement-savings',
      productId: 'dev-hdbp-vnd',
      status: 'ACTIVE',
    });
    this.savingsAccounts.set('platform-revenue:dev-hdbp-vnd', {
      accountNo: 'DEV-PLATFORM-REVENUE',
      active: true,
      availableBalance: 0,
      balance: 0,
      clientId: 'dev-settlement-client',
      currencyCode: 'VND',
      id: 'dev-platform-revenue-savings',
      productId: 'dev-hdbp-vnd',
      status: 'ACTIVE',
    });
  }
  private readonly loanProducts: FineractLoanProduct[] =
    DEVELOPMENT_LOAN_PRODUCT_DEFINITIONS.map(createDevelopmentLoanProduct);

  activateClient(
    clientId: string,
    activationDate?: string,
  ): Promise<FineractClient> {
    for (const [externalId, client] of this.clients) {
      if (client.id === clientId) {
        const activated = {
          ...client,
          activatedAt:
            client.activatedAt ??
            (activationDate
              ? new Date(`${activationDate}T00:00:00.000Z`)
              : new Date()),
          status: 'ACTIVE',
        };
        this.clients.set(externalId, activated);
        return Promise.resolve(activated);
      }
    }
    return Promise.reject(
      new Error('Development Fineract client was not found'),
    );
  }

  createSavingsAccount(input: {
    clientId: string;
    productId: string;
    initialBalance?: number;
  }): Promise<FineractSavingsAccount> {
    const key = `${input.clientId}:${input.productId}`;
    const existing = this.savingsAccounts.get(key);
    if (existing) return Promise.resolve(existing);

    const configuredBalance =
      input.initialBalance ?? this.developmentOpeningBalance();
    const account = {
      accountNo: `000000${this.savingsAccounts.size + 1}`,
      active: false,
      availableBalance: configuredBalance,
      balance: configuredBalance,
      clientId: input.clientId,
      currencyCode: 'VND',
      id: `dev-savings-${randomUUID()}`,
      productId: input.productId,
      status: 'SUBMITTED_AND_PENDING_APPROVAL',
    };
    this.savingsAccounts.set(key, account);
    return Promise.resolve(account);
  }

  createClient(input: CreateFineractClientInput): Promise<FineractClient> {
    const existing = this.clients.get(input.externalId);
    if (existing) {
      return Promise.resolve(existing);
    }

    const client = {
      accountNo: `DEV-${input.externalId.slice(0, 8)}`,
      activatedAt: null,
      externalId: input.externalId,
      id: `dev-fineract-${randomUUID()}`,
      officeId: 1,
      status: 'PENDING',
    };
    this.clients.set(input.externalId, client);
    return Promise.resolve(client);
  }

  findClientByExternalId(externalId: string): Promise<FineractClient | null> {
    return Promise.resolve(this.clients.get(externalId) ?? null);
  }

  getClientById(clientId: string): Promise<FineractClient | null> {
    for (const client of this.clients.values()) {
      if (client.id === clientId) return Promise.resolve(client);
    }
    return Promise.resolve(null);
  }

  findClientByPhoneNumber(
    _phoneNumber: string,
  ): Promise<FineractClient | null> {
    return Promise.resolve(null);
  }

  async verifySavingsAccountOwnership(
    clientId: string,
    accountId: string,
  ): Promise<boolean> {
    const account = await this.getSavingsAccount(accountId);
    return Boolean(account && account.clientId === clientId);
  }

  async approveSavingsAccount(
    accountId: string,
  ): Promise<FineractSavingsAccount> {
    const account = await this.getSavingsAccount(accountId);
    if (!account)
      throw new AppException(ErrorCode.FINERACT_SAVINGS_PRODUCT_UNAVAILABLE);
    const approved = { ...account, status: 'APPROVED' };
    this.replaceSavingsAccount(approved);
    return approved;
  }

  async activateSavingsAccount(
    accountId: string,
  ): Promise<FineractSavingsAccount> {
    const account = await this.getSavingsAccount(accountId);
    if (!account)
      throw new AppException(ErrorCode.FINERACT_SAVINGS_PRODUCT_UNAVAILABLE);
    const active = { ...account, active: true, status: 'ACTIVE' };
    this.replaceSavingsAccount(active);
    return active;
  }

  async transferSavingsFunds(
    input: FineractSavingsTransferInput,
  ): Promise<FineractSavingsTransferResult> {
    const existing = this.transfers.get(input.externalReference);
    if (existing) return existing;

    // Read/check/write without an await boundary: DEV mirrors an atomic provider debit.
    const from = [...this.savingsAccounts.values()].find(
      (account) => account.id === input.fromSavingsAccountId,
    );
    const to = [...this.savingsAccounts.values()].find(
      (account) => account.id === input.toSavingsAccountId,
    );
    if (!from || !to) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    }
    if (from.active !== true || to.active !== true) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
    }
    if (from.currencyCode !== to.currencyCode) {
      throw new AppException(ErrorCode.INVALID_PAYMENT_SOURCE);
    }
    if ((from.availableBalance ?? 0) < input.amount) {
      throw new AppException(ErrorCode.INSUFFICIENT_FUNDS);
    }

    const updatedFrom = {
      ...from,
      availableBalance: (from.availableBalance ?? 0) - input.amount,
      balance: (from.balance ?? 0) - input.amount,
    };
    const updatedTo = {
      ...to,
      availableBalance: (to.availableBalance ?? 0) + input.amount,
      balance: (to.balance ?? 0) + input.amount,
    };
    this.replaceSavingsAccount(updatedFrom);
    this.replaceSavingsAccount(updatedTo);

    const result = {
      providerReference: `dev-transfer-${randomUUID()}`,
      transactionId: input.externalReference,
    };
    this.transfers.set(input.externalReference, result);
    return result;
  }

  findSavingsTransfer(
    input: Pick<
      FineractSavingsTransferInput,
      | 'fromSavingsAccountId'
      | 'toSavingsAccountId'
      | 'amount'
      | 'externalReference'
    >,
  ): Promise<FineractSavingsTransferResult | null> {
    void input.fromSavingsAccountId;
    void input.toSavingsAccountId;
    void input.amount;
    return Promise.resolve(this.transfers.get(input.externalReference) ?? null);
  }

  getSavingsAccount(accountId: string): Promise<FineractSavingsAccount | null> {
    for (const account of this.savingsAccounts.values()) {
      if (account.id === accountId) return Promise.resolve(account);
    }
    return Promise.resolve(null);
  }

  findSavingsAccount(
    clientId: string,
    productId: string,
  ): Promise<FineractSavingsAccount | null> {
    return Promise.resolve(
      this.savingsAccounts.get(`${clientId}:${productId}`) ?? null,
    );
  }

  listSavingsProducts(): Promise<FineractSavingsProduct[]> {
    return Promise.resolve(this.savingsProducts);
  }

  listSavingsAccounts(): Promise<FineractSavingsAccount[]> {
    return Promise.resolve([...this.savingsAccounts.values()]);
  }

  private replaceSavingsAccount(account: FineractSavingsAccount): void {
    for (const [key, current] of this.savingsAccounts.entries()) {
      if (current.id === account.id) {
        this.savingsAccounts.set(key, account);
        return;
      }
    }
  }

  private developmentOpeningBalance(): number {
    const configured = Number(
      this.config?.get<string>('integrations.devDefaultSavingsBalance') ??
        3_000_000_000,
    );
    return Number.isFinite(configured) && configured >= 0 ? configured : 0;
  }

  listLoanProducts(): Promise<FineractLoanProduct[]> {
    return Promise.resolve(this.loanProducts);
  }

  listCharges(): Promise<FineractCharge[]> {
    return Promise.resolve([
      {
        active: true,
        amount: 1,
        chargeCalculationType: 'Percentage of amount',
        chargeTimeType: 'Disbursement',
        currencyCode: 'VND',
        id: '1',
        name: 'P2P Platform Service Fee',
        penalty: false,
      },
      {
        active: true,
        amount: 0,
        chargeCalculationType: 'Flat',
        chargeTimeType: 'Specified due date',
        currencyCode: 'VND',
        id: '2',
        name: 'P2P Overdue Interest',
        penalty: true,
      },
    ]);
  }

  async calculateLoanSchedule(input: any): Promise<any> {
    const principal = Number(input.principal ?? 0);
    const numberOfRepayments = Math.max(
      1,
      Math.trunc(
        Number(input.numberOfRepayments ?? input.loanTermFrequency ?? 1),
      ),
    );
    const repaymentEvery = Math.max(
      1,
      Math.trunc(Number(input.repaymentEvery ?? 1)),
    );
    const monthlyRate = Number(input.interestRatePerPeriod ?? 0) / 100;
    const equalPrincipal = Number(input.amortizationType ?? 0) === 0;
    const periodicPayment =
      equalPrincipal || monthlyRate === 0
        ? principal / numberOfRepayments
        : (principal * monthlyRate * (1 + monthlyRate) ** numberOfRepayments) /
          ((1 + monthlyRate) ** numberOfRepayments - 1);
    const requestedStartDate = new Date(
      `${input.expectedDisbursementDate ?? new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
    );
    const startDate = Number.isNaN(requestedStartDate.getTime())
      ? new Date()
      : requestedStartDate;
    let outstanding = principal;
    const periods = Array.from({ length: numberOfRepayments }, (_, index) => {
      const interestDue = this.roundCurrency(outstanding * monthlyRate);
      const principalDue =
        index === numberOfRepayments - 1
          ? this.roundCurrency(outstanding)
          : Math.min(
              outstanding,
              this.roundCurrency(
                equalPrincipal
                  ? periodicPayment
                  : periodicPayment - interestDue,
              ),
            );
      const totalDueForPeriod = this.roundCurrency(principalDue + interestDue);
      const closingPrincipal = this.roundCurrency(
        Math.max(0, outstanding - principalDue),
      );
      const dueDate = this.addMonths(startDate, (index + 1) * repaymentEvery);
      outstanding = closingPrincipal;
      return {
        period: index + 1,
        dueDate: [
          dueDate.getUTCFullYear(),
          dueDate.getUTCMonth() + 1,
          dueDate.getUTCDate(),
        ],
        principalDue,
        interestDue,
        totalDueForPeriod,
        totalOutstandingForPeriod: closingPrincipal,
      };
    });
    const fee = (input.charges ?? []).reduce((total: number, charge: any) => {
      const chargeCalculationType =
        typeof charge.chargeCalculationType === 'object'
          ? Number(charge.chargeCalculationType?.id)
          : Number(charge.chargeCalculationType);
      if (chargeCalculationType === 2) {
        return (
          total +
          (Number(input.principal || 0) * Number(charge.amount || 0)) / 100
        );
      }
      return total + Number(charge.amount || 0);
    }, 0);
    const totalInterest = this.roundCurrency(
      periods.reduce((total, period) => total + period.interestDue, 0),
    );
    const totalFee = this.roundCurrency(fee);
    return {
      totalPrincipalExpected: principal,
      totalInterestCharged: totalInterest,
      totalFeeChargesCharged: totalFee,
      totalFeeChargesDue: totalFee,
      totalRepaymentExpected: this.roundCurrency(
        principal + totalInterest + totalFee,
      ),
      periods,
    };
  }

  private roundCurrency(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private addMonths(date: Date, months: number): Date {
    const target = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
    );
    const lastDay = new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
    return target;
  }

  private readonly loans = new Map<string, any>();
  private readonly loanReschedules = new Map<string, any>();
  private readonly loanRescheduleByCorrelation = new Map<string, string>();
  private nextLoanId = 1000;
  private nextLoanRescheduleId = 1;
  private nextTransactionId = 50000;

  async createLoan(
    input: any,
  ): Promise<{ loanId: number; loanAccountNo: string; resourceId?: number }> {
    if (input.externalId && this.loans.has(input.externalId)) {
      return this.loans.get(input.externalId);
    }
    const id = this.nextLoanId++;
    const principal = Number(input.principal ?? 0);
    const repaymentSchedule = await this.calculateLoanSchedule(input);
    const loan = {
      loanId: id,
      resourceId: id,
      loanAccountNo: `LN-${id}`,
      id,
      accountNo: `LN-${id}`,
      externalId: input.externalId,
      interestRatePerPeriod: Number(input.interestRatePerPeriod ?? 0),
      disbursementDate: input.expectedDisbursementDate ?? null,
      summary: {
        daysInArrears: 0,
        principalOutstanding: principal,
      },
      repaymentSchedule,
      loanCharges: (input.charges ?? []).map((charge: any) => ({
        ...charge,
        amount: Number(charge.amount ?? 0),
        amountPaid: 0,
        amountOutstanding: Number(charge.amount ?? 0),
      })),
      transactions: [] as FineractLoanTransaction[],
      status: {
        id: 100,
        code: 'loanStatusType.submitted.and.pending.approval',
        value: 'Submitted and pending approval',
      },
    };
    if (input.externalId) {
      this.loans.set(input.externalId, loan);
    }
    return loan;
  }

  async createLoanReschedule(input: any): Promise<{ resourceId: string }> {
    const existing = this.loanRescheduleByCorrelation.get(input.correlationKey);
    if (existing) return { resourceId: existing };
    const resourceId = String(this.nextLoanRescheduleId++);
    this.loanReschedules.set(resourceId, {
      id: resourceId,
      status: 'PENDING',
      ...input,
    });
    this.loanRescheduleByCorrelation.set(input.correlationKey, resourceId);
    return { resourceId };
  }

  async getLoanReschedule(requestId: string) {
    return this.loanReschedules.get(requestId) ?? null;
  }
  async previewLoanReschedule(requestId: string) {
    const request = this.loanReschedules.get(requestId);
    if (!request) throw new Error('Development reschedule request not found');
    return {
      repaymentSchedule: {
        periods: this.toFineractReschedulePeriods(
          request.proposedSchedule ?? [],
        ),
      },
    };
  }
  async approveLoanReschedule(requestId: string, approvedOnDate: string) {
    const request = this.loanReschedules.get(requestId);
    if (!request) throw new Error('Development reschedule request not found');
    request.status = 'APPROVED';
    request.approvedOnDate = approvedOnDate;
    const loan = await this.getLoan(String(request.loanId));
    if (loan && request.proposedSchedule) {
      const periods = this.toFineractReschedulePeriods(
        request.proposedSchedule,
      );
      loan.repaymentSchedule = {
        periods,
        totalPrincipalExpected: periods.reduce(
          (sum: number, period: any) => sum + period.principalDue,
          0,
        ),
        totalInterestCharged: periods.reduce(
          (sum: number, period: any) => sum + period.interestDue,
          0,
        ),
        totalRepaymentExpected: periods.reduce(
          (sum: number, period: any) => sum + period.totalDueForPeriod,
          0,
        ),
      };
    }
    return request;
  }

  private toFineractReschedulePeriods(items: any[]) {
    return items.map((item) => {
      const parsed = new Date(item.dueDate);
      if (Number.isNaN(parsed.getTime()))
        throw new Error('Development reschedule due date is invalid');
      return {
        period: Number(item.installmentNumber),
        dueDate: [
          parsed.getUTCFullYear(),
          parsed.getUTCMonth() + 1,
          parsed.getUTCDate(),
        ],
        principalDue: Number(item.principal ?? 0),
        principalPaid: 0,
        interestDue: Number(item.interest ?? 0),
        interestPaid: 0,
        feeChargesDue: Number(item.fees ?? 0),
        feeChargesPaid: 0,
        penaltyChargesDue: Number(item.penalties ?? 0),
        penaltyChargesPaid: 0,
        totalDueForPeriod: Number(item.total ?? 0),
      };
    });
  }
  async rejectLoanReschedule(requestId: string, rejectedOnDate: string) {
    const request = this.loanReschedules.get(requestId);
    if (!request) throw new Error('Development reschedule request not found');
    request.status = 'REJECTED';
    request.rejectedOnDate = rejectedOnDate;
    return request;
  }

  async findLoanByExternalId(externalId: string): Promise<{
    id: number;
    accountNo: string;
    status: any;
    principal?: number;
    timeline?: any;
    summary?: { principalOutstanding?: number };
  } | null> {
    return this.loans.get(externalId) || null;
  }

  async getLoan(loanId: string): Promise<{
    id: number;
    accountNo: string;
    status: any;
    principal?: number;
    timeline?: any;
    summary?: { principalOutstanding?: number };
    repaymentSchedule?: any;
    transactions?: any[];
  } | null> {
    for (const loan of this.loans.values()) {
      if (String(loan.id) === loanId) return loan;
    }
    const numId = Number(loanId);
    if (Number.isInteger(numId) && numId >= 1000) {
      const schedule = await this.calculateLoanSchedule({
        principal: 1000000,
        numberOfRepayments: 12,
        repaymentEvery: 1,
        interestRatePerPeriod: 1.5,
      });
      const synthesized = {
        id: numId,
        loanId: numId,
        accountNo: `LN-${numId}`,
        loanAccountNo: `LN-${numId}`,
        summary: {
          daysInArrears: 0,
          principalOutstanding: 1000000,
        },
        repaymentSchedule: schedule,
        transactions: [] as FineractLoanTransaction[],
        status: {
          id: 300,
          code: 'loanStatusType.active',
          value: 'Active',
        },
      };
      this.loans.set(`synth_${numId}`, synthesized);
      return synthesized;
    }
    return null;
  }

  hydrateLoan(loanId: string, loan: Record<string, unknown>): void {
    for (const existing of this.loans.values()) {
      if (String(existing.id) === loanId) return;
    }
    const key = String(loan.externalId ?? loanId);
    this.loans.set(key, {
      ...loan,
      id: loanId,
      loanId,
    });
  }

  async approveLoan(loanId: string, input: any): Promise<any> {
    for (const [key, loan] of this.loans) {
      if (String(loan.id) === loanId) {
        loan.status = {
          id: 200,
          code: 'loanStatusType.approved',
          value: 'Approved',
        };
        loan.timeline = {
          ...loan.timeline,
          approvedOnDate: this.toTimelineDate(input.approvedOnDate),
        };
        this.loans.set(key, loan);
        return loan;
      }
    }
    throw new AppException(ErrorCode.LOAN_NOT_FOUND);
  }

  async disburseLoan(
    loanId: string,
    input: {
      actualDisbursementDate: string;
      transactionAmount: number;
      externalId?: string;
    },
  ): Promise<any> {
    let target: any = null;
    for (const loan of this.loans.values()) {
      if (String(loan.id) === loanId) {
        target = loan;
        break;
      }
    }
    if (!target) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    target.status = {
      code: 'loanStatusType.active',
      id: 300,
      value: 'Active',
    };
    target.timeline = {
      ...target.timeline,
      actualDisbursementDate: this.toTimelineDate(input.actualDisbursementDate),
    };
    return { loanId, resourceId: loanId };
  }

  async repayLoan(
    loanId: string,
    input: {
      transactionDate: string;
      transactionAmount: number;
      externalId?: string;
    },
  ): Promise<any> {
    let target: any = null;
    for (const loan of this.loans.values()) {
      if (String(loan.id) === loanId) {
        target = loan;
        break;
      }
    }
    if (!target) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    const existing = (target.transactions ?? []).find(
      (transaction: FineractLoanTransaction) =>
        transaction.externalId === input.externalId,
    );
    if (existing) return existing;

    const amount = Math.trunc(Number(input.transactionAmount));
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new AppException(ErrorCode.INVALID_DECIMAL_VALUE);
    }

    let remaining = amount;
    let principalPortion = 0;
    let interestPortion = 0;
    let feeChargesPortion = 0;
    let penaltyChargesPortion = 0;
    const periods = target.repaymentSchedule?.periods ?? [];
    for (const period of periods) {
      if (remaining <= 0) break;
      const penaltyDue = Math.max(
        0,
        Math.trunc(Number(period.penaltyChargesDue ?? 0)),
      );
      const penaltyPaid = Math.max(
        0,
        Math.trunc(Number(period.penaltyChargesPaid ?? 0)),
      );
      const penaltyRemaining = Math.max(0, penaltyDue - penaltyPaid);
      const appliedPenalty = Math.min(remaining, penaltyRemaining);
      remaining -= appliedPenalty;
      penaltyChargesPortion += appliedPenalty;
      period.penaltyChargesPaid = penaltyPaid + appliedPenalty;

      const feesDue = Math.max(
        0,
        Math.trunc(Number(period.feeChargesDue ?? 0)),
      );
      const feesPaid = Math.max(
        0,
        Math.trunc(Number(period.feeChargesPaid ?? 0)),
      );
      const feesRemaining = Math.max(0, feesDue - feesPaid);
      const appliedFee = Math.min(remaining, feesRemaining);
      remaining -= appliedFee;
      feeChargesPortion += appliedFee;
      period.feeChargesPaid = feesPaid + appliedFee;

      const interestDue = Math.max(
        0,
        Math.trunc(Number(period.interestDue ?? 0)),
      );
      const principalDue = Math.max(
        0,
        Math.trunc(Number(period.principalDue ?? 0)),
      );
      const interestPaid = Math.max(
        0,
        Math.trunc(Number(period.interestPaid ?? 0)),
      );
      const principalPaid = Math.max(
        0,
        Math.trunc(Number(period.principalPaid ?? 0)),
      );
      const interestRemaining = Math.max(0, interestDue - interestPaid);
      const principalRemaining = Math.max(0, principalDue - principalPaid);
      const appliedInterest = Math.min(remaining, interestRemaining);
      remaining -= appliedInterest;
      interestPortion += appliedInterest;
      const appliedPrincipal = Math.min(remaining, principalRemaining);
      remaining -= appliedPrincipal;
      principalPortion += appliedPrincipal;
      period.interestPaid = interestPaid + appliedInterest;
      period.principalPaid = principalPaid + appliedPrincipal;
      const loanCharges = target.loanCharges ?? [];
      let chargePaidRemaining = appliedPenalty;
      for (const charge of loanCharges.filter(
        (item: any) => item.installmentNumber === Number(period.period),
      )) {
        const chargeOutstanding = Math.max(
          0,
          charge.amount - charge.amountPaid,
        );
        const paid = Math.min(chargePaidRemaining, chargeOutstanding);
        charge.amountPaid += paid;
        charge.amountOutstanding = Math.max(
          0,
          charge.amount - charge.amountPaid,
        );
        chargePaidRemaining -= paid;
        if (chargePaidRemaining <= 0) break;
      }
    }

    const outstandingPrincipal = Math.max(
      0,
      Math.trunc(Number(target.summary?.principalOutstanding ?? 0)),
    );
    if (remaining > 0 && outstandingPrincipal > principalPortion) {
      const extraPrincipal = Math.min(
        remaining,
        outstandingPrincipal - principalPortion,
      );
      principalPortion += extraPrincipal;
      remaining -= extraPrincipal;
    }

    if (target.summary) {
      target.summary.principalOutstanding = Math.max(
        0,
        outstandingPrincipal - principalPortion,
      );
      if (target.summary.principalOutstanding <= 0) {
        target.status = { code: 'loanStatusType.closed.obligations.met' };
      }
    }

    const transaction: FineractLoanTransaction = {
      amount,
      externalId: input.externalId,
      feeChargesPortion,
      id: this.nextTransactionId++,
      interestPortion,
      loanId,
      penaltyChargesPortion,
      principalPortion,
      transactionDate: input.transactionDate,
      type: 'repayment',
    };
    target.transactions = [...(target.transactions ?? []), transaction];
    return transaction;
  }

  async listLoanCharges(loanId: string) {
    const target = [...this.loans.values()].find(
      (loan: any) => String(loan.id) === loanId,
    );
    if (!target) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return (target.loanCharges ?? []).map((charge: any) => ({ ...charge }));
  }

  async createLoanCharge(
    loanId: string,
    input: {
      chargeId: string;
      amount: number;
      dueDate: string;
      externalId: string;
      expectedInstallmentNumber?: number;
    },
  ): Promise<FineractLoanCharge> {
    const target = [...this.loans.values()].find(
      (loan: any) => String(loan.id) === loanId,
    );
    if (!target) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    target.loanCharges ??= [];
    const existing = target.loanCharges.find(
      (charge: any) => charge.externalId === input.externalId,
    );
    if (existing) return { ...existing };
    const dueAt = this.parseFineractDate(input.dueDate);
    const periods = target.repaymentSchedule?.periods ?? [];
    const period =
      periods.find((candidate: any) => {
        const candidateDate = this.dateArrayToDate(candidate.dueDate);
        const remaining =
          Number(candidate.principalDue ?? 0) -
          Number(candidate.principalPaid ?? 0) +
          Number(candidate.interestDue ?? 0) -
          Number(candidate.interestPaid ?? 0) +
          Number(candidate.penaltyChargesDue ?? 0) -
          Number(candidate.penaltyChargesPaid ?? 0);
        return (
          candidateDate &&
          candidateDate.getTime() === dueAt.getTime() &&
          remaining > 0
        );
      }) ??
      periods.find((candidate: any) => {
        const candidateDate = this.dateArrayToDate(candidate.dueDate);
        return candidateDate && candidateDate <= dueAt;
      }) ??
      periods[periods.length - 1];
    if (!period)
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
    const installmentNumber = Number(period.period);
    period.penaltyChargesDue =
      Number(period.penaltyChargesDue ?? 0) + input.amount;
    period.totalDueForPeriod =
      Number(period.totalDueForPeriod ?? 0) + input.amount;
    const charge = {
      id: `dev-overdue-charge-${randomUUID()}`,
      chargeId: input.chargeId,
      externalId: input.externalId,
      amount: input.amount,
      amountPaid: 0,
      amountOutstanding: input.amount,
      dueDate: input.dueDate,
      penalty: true,
      installmentNumber,
    };
    target.loanCharges.push(charge);
    return { ...charge };
  }

  async getLoanForeclosureTemplate(
    loanId: string,
    input: { transactionDate: string },
  ): Promise<any> {
    const target = [...this.loans.values()].find(
      (loan: any) => String(loan.id) === loanId,
    );
    if (!target) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    const principal = Math.max(
      0,
      Math.trunc(Number(target.summary?.principalOutstanding ?? 0)),
    );
    const cutoff = this.parseFineractDate(input.transactionDate);
    let interest = 0;
    let fees = 0;
    let penalties = 0;
    let periodStart = target.disbursementDate
      ? this.parseFineractDate(String(target.disbursementDate))
      : null;
    const actualOutstandingPrincipal = Math.max(
      0,
      Math.trunc(Number(target.summary?.principalOutstanding ?? 0)),
    );
    const monthlyRate = Number(target.interestRatePerPeriod ?? 0) / 100;
    for (const period of target.repaymentSchedule?.periods ?? []) {
      const dueDate = this.dateArrayToDate(period.dueDate);
      if (!dueDate) continue;
      if (dueDate <= cutoff) {
        interest += Math.max(
          0,
          Math.trunc(Number(period.interestDue ?? 0)) -
            Math.trunc(Number(period.interestPaid ?? 0)),
        );
        fees += Math.max(
          0,
          Math.trunc(Number(period.feeChargesDue ?? 0)) -
            Math.trunc(Number(period.feeChargesPaid ?? 0)),
        );
        penalties += Math.max(
          0,
          Math.trunc(Number(period.penaltyChargesDue ?? 0)) -
            Math.trunc(Number(period.penaltyChargesPaid ?? 0)),
        );
      } else if (periodStart && periodStart < cutoff && monthlyRate > 0) {
        const totalPeriodDays = Math.max(
          1,
          Math.round((dueDate.getTime() - periodStart.getTime()) / 86_400_000),
        );
        const elapsedDays = Math.max(
          0,
          Math.min(
            totalPeriodDays,
            Math.round((cutoff.getTime() - periodStart.getTime()) / 86_400_000),
          ),
        );
        interest += Math.round(
          (actualOutstandingPrincipal * monthlyRate * elapsedDays) /
            totalPeriodDays,
        );
      }
      periodStart = dueDate;
    }
    return {
      amount: principal + interest + fees + penalties,
      feeChargesPortion: fees,
      interestPortion: interest,
      penaltyChargesPortion: penalties,
      principalPortion: principal,
    };
  }

  async forecloseLoan(
    loanId: string,
    input: { transactionDate: string; externalId?: string },
  ): Promise<any> {
    const target = [...this.loans.values()].find(
      (loan: any) => String(loan.id) === loanId,
    );
    if (!target) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    const existing = (target.transactions ?? []).find(
      (transaction: FineractLoanTransaction) =>
        transaction.externalId === input.externalId,
    );
    if (existing) return existing;

    const quote = await this.getLoanForeclosureTemplate(loanId, input);
    const transaction: FineractLoanTransaction = {
      amount: quote.amount,
      externalId: input.externalId,
      feeChargesPortion: quote.feeChargesPortion,
      id: this.nextTransactionId++,
      interestPortion: quote.interestPortion,
      loanId,
      penaltyChargesPortion: quote.penaltyChargesPortion,
      principalPortion: quote.principalPortion,
      transactionDate: input.transactionDate,
      type: 'foreclosure',
    };
    target.summary = { ...target.summary, principalOutstanding: 0 };
    target.status = {
      code: 'loanStatusType.closed.obligations.met',
      id: 600,
      value: 'Closed (obligations met)',
    };
    for (const period of target.repaymentSchedule?.periods ?? []) {
      period.principalPaid = Number(period.principalDue ?? 0);
      period.interestPaid = Number(period.interestDue ?? 0);
      period.feeChargesPaid = Number(period.feeChargesDue ?? 0);
      period.penaltyChargesPaid = Number(period.penaltyChargesDue ?? 0);
    }
    for (const charge of target.loanCharges ?? []) {
      charge.amountPaid = charge.amount;
      charge.amountOutstanding = 0;
    }
    target.transactions = [...(target.transactions ?? []), transaction];
    return transaction;
  }

  private dateArrayToDate(value: unknown): Date | null {
    if (!Array.isArray(value) || value.length < 3) return null;
    const [year, month, day] = value.map(Number);
    if (![year, month, day].every(Number.isInteger)) return null;
    return new Date(year, month - 1, day);
  }

  private parseFineractDate(value: string): Date {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
    const match = value.match(/^(\d{1,2}) ([A-Za-z]+) (\d{4})$/);
    if (!match) return new Date();
    const month = new Date(`${match[2]} 1, ${match[3]}`).getMonth();
    return new Date(Number(match[3]), month, Number(match[1]));
  }

  private toTimelineDate(value: string): number[] {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').map(Number);
    const date = this.parseFineractDate(value);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  }

  async listLoanTransactions(
    loanId: string,
  ): Promise<FineractLoanTransaction[]> {
    for (const loan of this.loans.values()) {
      if (String(loan.id) === loanId) {
        return [...(loan.transactions ?? [])];
      }
    }
    throw new AppException(ErrorCode.LOAN_NOT_FOUND);
  }
}
