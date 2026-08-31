import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  CreateFineractClientInput,
  CreateIdentityUserInput,
  FineractClient,
  FineractClientApi,
  FineractCharge,
  FineractLoanProduct,
  FineractSavingsAccount,
  FineractSavingsProduct,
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
  private readonly loanProducts: FineractLoanProduct[] = [
    {
      id: 999,
      name: 'Dev Mock Loan Product',
      shortName: 'MOCK',
      description: 'Generic mock product for isolated DEV mode',
      currency: { code: 'VND', name: 'Vietnamese Dong', decimalPlaces: 0 },
      principal: 10000000,
      minPrincipal: 1000000,
      maxPrincipal: 1000000000,
      numberOfRepayments: 12,
      minNumberOfRepayments: 1,
      maxNumberOfRepayments: 120,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2,
        code: 'repaymentFrequency.periodMonths',
        value: 'Months',
      },
      interestRatePerPeriod: 1.5,
      minInterestRatePerPeriod: 0.1,
      maxInterestRatePerPeriod: 10.0,
      interestRateFrequencyType: {
        id: 2,
        code: 'interestRateFrequency.periodMonths',
        value: 'Per Month',
      },
      amortizationType: {
        id: 1,
        code: 'amortizationType.equal.installments',
        value: 'Equal installments',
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
        },
      ],
      status: 'loanProduct.active',
    },
  ];

  activateClient(clientId: string): Promise<FineractClient> {
    for (const [externalId, client] of this.clients) {
      if (client.id === clientId) {
        const activated = {
          ...client,
          activatedAt: client.activatedAt ?? new Date(),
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
  }): Promise<FineractSavingsAccount> {
    const key = `${input.clientId}:${input.productId}`;
    const existing = this.savingsAccounts.get(key);
    if (existing) return Promise.resolve(existing);

    const account = {
      accountNo: `000000${this.savingsAccounts.size + 1}`,
      active: false,
      availableBalance: 0,
      balance: 0,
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

  listClients(): Promise<FineractClient[]> {
    return Promise.resolve([...this.clients.values()]);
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
    ]);
  }

  async calculateLoanSchedule(input: any): Promise<any> {
    const fee = (input.charges ?? []).reduce((total: number, charge: any) => {
      if (Number(charge.chargeCalculationType) === 2) {
        return (
          total +
          (Number(input.principal || 0) * Number(charge.amount || 0)) / 100
        );
      }
      return total + Number(charge.amount || 0);
    }, 0);
    return {
      totalPrincipalExpected: input.principal,
      totalInterestCharged: 0,
      totalFeeChargesCharged: fee,
      totalRepaymentExpected: input.principal + fee,
      periods: [],
    };
  }

  private readonly loans = new Map<string, any>();
  private nextLoanId = 1000;

  async createLoan(
    input: any,
  ): Promise<{ loanId: number; loanAccountNo: string; resourceId?: number }> {
    if (input.externalId && this.loans.has(input.externalId)) {
      return this.loans.get(input.externalId);
    }
    const id = this.nextLoanId++;
    const loan = {
      loanId: id,
      resourceId: id,
      loanAccountNo: `LN-${id}`,
      id,
      accountNo: `LN-${id}`,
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
  } | null> {
    for (const loan of this.loans.values()) {
      if (String(loan.id) === loanId) return loan;
    }
    return null;
  }

  async approveLoan(loanId: string, input: any): Promise<any> {
    for (const [key, loan] of this.loans) {
      if (String(loan.id) === loanId) {
        loan.status = {
          id: 200,
          code: 'loanStatusType.approved',
          value: 'Approved',
        };
        loan.timeline = { ...loan.timeline, approvedOnDate: [2026, 8, 10] };
        this.loans.set(key, loan);
        return loan;
      }
    }
    throw new AppException(ErrorCode.LOAN_NOT_FOUND);
  }

  async disburseLoan(
    loanId: string,
    input: { actualDisbursementDate: string; transactionAmount: number },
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
      actualDisbursementDate: [2026, 8, 10],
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

    if (target.summary && target.summary.principalOutstanding) {
      target.summary.principalOutstanding -= input.transactionAmount;
      if (target.summary.principalOutstanding <= 0) {
        target.summary.principalOutstanding = 0;
        target.status = { code: 'loanStatusType.closed.obligations.met' };
      }
    }

    return { loanId, resourceId: Math.floor(Math.random() * 10000) };
  }
}
