import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  CreateFineractClientInput,
  CreateIdentityUserInput,
  FineractClient,
  FineractClientApi,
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
    { id: 'dev-default-savings-product', name: 'Development Savings' },
  ];
  private readonly loanProducts: FineractLoanProduct[] = [
    {
      id: 1,
      name: 'P2P Consumer Loan',
      shortName: 'P2PC',
      description: 'Personal consumer loan via P2P',
      currency: { code: 'VND', name: 'Vietnamese Dong', decimalPlaces: 0 },
      principal: 10000000,
      minPrincipal: 5000000,
      maxPrincipal: 100000000,
      numberOfRepayments: 12,
      minNumberOfRepayments: 3,
      maxNumberOfRepayments: 36,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2,
        code: 'repaymentFrequency.periodMonths',
        value: 'Months',
      },
      interestRatePerPeriod: 1.5,
      minInterestRatePerPeriod: 1.0,
      maxInterestRatePerPeriod: 3.0,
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
      interestType: { id: 0, code: 'interestType.flat', value: 'Flat' },
      status: 'loanProduct.active',
    },
    {
      id: 2,
      name: 'P2P Business Loan',
      shortName: 'P2PB',
      description: 'Small business loan via P2P',
      currency: { code: 'VND', name: 'Vietnamese Dong', decimalPlaces: 0 },
      principal: 50000000,
      minPrincipal: 20000000,
      maxPrincipal: 500000000,
      numberOfRepayments: 24,
      minNumberOfRepayments: 6,
      maxNumberOfRepayments: 60,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2,
        code: 'repaymentFrequency.periodMonths',
        value: 'Months',
      },
      interestRatePerPeriod: 1.2,
      minInterestRatePerPeriod: 0.8,
      maxInterestRatePerPeriod: 2.5,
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
      id: `dev-savings-${randomUUID()}`,
      productId: input.productId,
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

  async verifySavingsAccountOwnership(
    clientId: string,
    accountId: string,
  ): Promise<boolean> {
    return true; // Mock behavior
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

  listLoanProducts(): Promise<FineractLoanProduct[]> {
    return Promise.resolve(this.loanProducts);
  }

  async calculateLoanSchedule(input: any): Promise<any> {
    return {
      totalPrincipalExpected: input.principal,
      totalInterestCharged: 0,
      totalRepaymentExpected: input.principal,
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
    throw new Error('Loan not found');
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
      throw new Error('Loan not found');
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
      throw new Error('Loan not found');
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
