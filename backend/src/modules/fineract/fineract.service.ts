import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FINERACT_CLIENT } from '@integrations/integration.types';
import type {
  FineractClientApi,
  FineractLoanCharge,
  FineractLoanTransaction,
} from '@integrations/integration.types';
import { FineractClientMapping } from './schemas/fineract-client.schema';
import { User } from '@modules/users/schemas/user.schema';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class FineractService {
  constructor(
    @Inject(FINERACT_CLIENT) private readonly client: FineractClientApi,
    @InjectModel(FineractClientMapping.name)
    private readonly mappings: Model<FineractClientMapping>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private readonly clientResolutionInFlight = new Map<
    string,
    ReturnType<FineractService['ensureClient']>
  >();
  private readonly loanHydrationInFlight = new Map<string, Promise<any>>();

  findClient(userId: string) {
    const existing = this.clientResolutionInFlight.get(userId);
    if (existing) return existing;
    const resolution = this.ensureClient(userId).finally(() =>
      this.clientResolutionInFlight.delete(userId),
    );
    this.clientResolutionInFlight.set(userId, resolution);
    return resolution;
  }

  async ensureClient(userId: string) {
    const mapping = await this.mappings.findOne({ userId }).lean().exec();
    if (mapping?.clientId) {
      const mappedClient = await this.client
        .getClientById(mapping.clientId)
        .catch(() => null);
      if (mappedClient) return mappedClient;
    }

    const externalClient = await this.client.findClientByExternalId(userId);
    if (!externalClient) {
      const user = await this.users.findOne({ id: userId }).lean().exec();
      if (!user) return null;
      const phoneClient = await this.client.findClientByPhoneNumber(
        user.phoneNumber,
      );
      if (phoneClient) {
        await this.persistMapping(userId, phoneClient);
        return phoneClient;
      }
      const created = await this.client.createClient({
        dateOfBirth: user.dateOfBirth ?? undefined,
        externalId: user.id,
        fullName: user.fullName,
        phoneNumber: user.phoneNumber,
      });
      const provisioned =
        created.status === 'ACTIVE'
          ? created
          : { ...created, ...(await this.client.activateClient(created.id)) };
      await this.persistMapping(userId, provisioned);
      return provisioned;
    }

    await this.persistMapping(userId, externalClient);
    return externalClient;
  }

  async ensureDemoClient(input: {
    externalId: string;
    fullName: string;
    phoneNumber: string;
    activationDate: string;
  }) {
    const existing = await this.client.findClientByExternalId(input.externalId);
    if (existing?.id) {
      if (existing.status?.toUpperCase() !== 'ACTIVE') {
        return this.client.activateClient(existing.id, input.activationDate);
      }
      return existing;
    }
    const created = await this.client.createClient({
      externalId: input.externalId,
      fullName: input.fullName,
      phoneNumber: input.phoneNumber,
      submittedOnDate: input.activationDate,
    });
    return this.client.activateClient(created.id, input.activationDate);
  }

  private persistMapping(userId: string, externalClient: any) {
    return this.mappings
      .updateOne(
        { userId },
        {
          $set: {
            clientId: externalClient.id,
            externalId: externalClient.externalId ?? userId,
            accountNo: externalClient.accountNo ?? null,
            officeId: externalClient.officeId ?? null,
            status: externalClient.status ?? 'ACTIVE',
            activatedAt: externalClient.activatedAt ?? null,
            syncStatus: 'SYNCED',
            lastSyncedAt: new Date(),
          },
          $setOnInsert: { id: randomUUID() },
        },
        { upsert: true },
      )
      .exec();
  }

  listLoanProducts() {
    return this.client.listLoanProducts();
  }

  verifySavingsAccountOwnership(clientId: string, accountId: string) {
    return this.client.verifySavingsAccountOwnership(clientId, accountId);
  }

  isDevelopmentProvider(): boolean {
    return (
      this.config?.get<string>('integrations.fineractProvider') ===
      'development'
    );
  }

  listSavingsProducts() {
    return this.client.listSavingsProducts();
  }

  listSavingsAccounts() {
    return this.client.listSavingsAccounts();
  }

  listCharges() {
    return this.client.listCharges();
  }

  findSavingsAccount(clientId: string, productId: string) {
    return this.client.findSavingsAccount(clientId, productId);
  }

  createSavingsAccount(input: {
    clientId: string;
    productId: string;
    initialBalance?: number;
  }) {
    return this.client.createSavingsAccount(input);
  }

  approveSavingsAccount(accountId: string) {
    return this.client.approveSavingsAccount(accountId);
  }

  activateSavingsAccount(accountId: string) {
    return this.client.activateSavingsAccount(accountId);
  }

  transferSavingsFunds(
    input: Parameters<FineractClientApi['transferSavingsFunds']>[0],
  ) {
    return this.client.transferSavingsFunds(input);
  }

  findSavingsTransfer(
    input: Parameters<FineractClientApi['findSavingsTransfer']>[0],
  ) {
    return this.client.findSavingsTransfer(input);
  }

  getSettlementSavingsAccountId(): string {
    const configured = this.config?.get<string>(
      'integrations.fineractSettlementSavingsAccountId',
    );
    if (configured) return configured;
    if (
      this.config?.get<string>('integrations.fineractProvider') ===
      'development'
    ) {
      return 'dev-settlement-savings';
    }
    throw new AppException(ErrorCode.SETTLEMENT_ACCOUNT_NOT_CONFIGURED);
  }

  getPlatformRevenueSavingsAccountId(): string {
    const configured = this.config?.get<string>(
      'integrations.fineractPlatformRevenueSavingsAccountId',
    );
    if (configured) return configured;
    if (
      this.config?.get<string>('integrations.fineractProvider') ===
      'development'
    ) {
      return 'dev-platform-revenue-savings';
    }
    throw new AppException(ErrorCode.SETTLEMENT_ACCOUNT_NOT_CONFIGURED, {
      message: 'Platform revenue savings account is not configured',
    });
  }

  getPlatformFeeChargeId(): string | null {
    const configured = this.config?.get<string>(
      'integrations.fineractPlatformFeeChargeId',
    );
    if (configured) return String(configured);
    if (
      this.config?.get<string>('integrations.fineractProvider') ===
      'development'
    ) {
      return '1';
    }
    return null;
  }

  getSavingsAccount(accountId: string) {
    return this.client.getSavingsAccount(accountId);
  }

  calculateLoanSchedule(input: any) {
    return this.client.calculateLoanSchedule(input);
  }

  createLoan(input: any) {
    return this.client.createLoan(input);
  }

  async findLoanByExternalId(externalId: string) {
    return this.client.findLoanByExternalId(externalId);
  }

  async getLoan(loanId: string) {
    await this.ensureDevelopmentLoanHydrated(loanId);
    return this.client.getLoan(loanId);
  }

  private ensureDevelopmentLoanHydrated(loanId: string) {
    if (
      !this.isDevelopmentProvider() ||
      typeof (this.client as { hydrateLoan?: unknown }).hydrateLoan !==
        'function'
    ) {
      return Promise.resolve(null);
    }
    const existing = this.loanHydrationInFlight.get(loanId);
    if (existing) return existing;
    const resolution = this.hydrateDevelopmentLoan(loanId).finally(() =>
      this.loanHydrationInFlight.delete(loanId),
    );
    this.loanHydrationInFlight.set(loanId, resolution);
    return resolution;
  }

  private async hydrateDevelopmentLoan(loanId: string) {
    const existing = await this.client.getLoan(loanId);
    if (existing) return existing;

    const db = this.users?.db;
    if (!db) return null;

    const loanDoc = await db
      .collection('loans')
      .findOne({ fineractLoanId: loanId });
    if (!loanDoc) return null;

    const principal = Math.max(
      0,
      Math.round(Number(loanDoc.amount?.toString() ?? 0)),
    );
    const termMonths = Math.max(
      1,
      Math.trunc(Number(loanDoc.termMonths ?? 12)),
    );
    const annualRate = Number(loanDoc.annualInterestRate?.toString() ?? 15);
    const monthlyRate = Number(
      loanDoc.acceptedInterestRatePerPeriod?.toString() ?? annualRate / 12,
    );
    const rawDisbursedAt = loanDoc.actualDisbursementDate
      ? new Date(loanDoc.actualDisbursementDate)
      : new Date(loanDoc.createdAt ?? Date.now());
    const disbursedAt = Number.isNaN(rawDisbursedAt.getTime())
      ? new Date()
      : rawDisbursedAt;
    const disbursedDateStr = disbursedAt.toISOString().slice(0, 10);

    const baseSchedule = await this.client.calculateLoanSchedule({
      principal,
      numberOfRepayments: termMonths,
      repaymentEvery: 1,
      interestRatePerPeriod: monthlyRate,
      expectedDisbursementDate: disbursedDateStr,
    });

    const rawPeriods = Array.isArray(baseSchedule?.periods)
      ? baseSchedule.periods
      : [];
    let allocatedPrincipal = 0;
    const periods = rawPeriods.map((period: any, index: number) => {
      const isLast = index === rawPeriods.length - 1;
      const principalDue = isLast
        ? Math.max(0, principal - allocatedPrincipal)
        : Math.max(0, Math.round(Number(period.principalDue ?? 0)));
      allocatedPrincipal += principalDue;
      const interestDue = Math.max(
        0,
        Math.round(Number(period.interestDue ?? 0)),
      );
      const feeChargesDue = Math.max(
        0,
        Math.round(Number(period.feeChargesDue ?? 0)),
      );
      const penaltyChargesDue = Math.max(
        0,
        Math.round(Number(period.penaltyChargesDue ?? 0)),
      );
      return {
        ...period,
        principalDue,
        interestDue,
        feeChargesDue,
        penaltyChargesDue,
        principalPaid: 0,
        interestPaid: 0,
        feeChargesPaid: 0,
        penaltyChargesPaid: 0,
        totalDueForPeriod:
          principalDue + interestDue + feeChargesDue + penaltyChargesDue,
        complete: false,
      };
    });

    const completedPayments = await db
      .collection('payments')
      .find({
        loanId: loanDoc.id,
        status: 'COMPLETED',
        type: { $in: ['REPAYMENT', 'EARLY_SETTLEMENT'] },
      })
      .sort({ installmentNumber: 1, completedAt: 1 })
      .toArray();

    const settledInDb = ['SETTLED', 'REPAID', 'CLOSED'].includes(
      String(loanDoc.status ?? ''),
    );
    const hasEarlySettlement = completedPayments.some(
      (p) => p.type === 'EARLY_SETTLEMENT',
    );

    if (settledInDb || hasEarlySettlement) {
      for (const period of periods) {
        period.principalPaid = period.principalDue;
        period.interestPaid = period.interestDue;
        period.feeChargesPaid = period.feeChargesDue;
        period.penaltyChargesPaid = period.penaltyChargesDue;
        period.complete = true;
      }
    } else {
      for (const payment of completedPayments) {
        const instNum = Number(payment.installmentNumber);
        const period =
          Number.isInteger(instNum) && instNum > 0
            ? periods.find((item: any) => Number(item.period) === instNum)
            : periods.find((item: any) => !item.complete);
        if (!period) continue;
        const paidPrincipal = Math.round(
          Number(payment.principalAmount?.toString() ?? period.principalDue),
        );
        const paidInterest = Math.round(
          Number(payment.interestAmount?.toString() ?? period.interestDue),
        );
        const paidFee = Math.round(
          Number(payment.feeAmount?.toString() ?? period.feeChargesDue),
        );
        period.principalPaid = Math.min(
          period.principalDue,
          period.principalPaid + Math.max(0, paidPrincipal),
        );
        period.interestPaid = Math.min(
          period.interestDue,
          period.interestPaid + Math.max(0, paidInterest),
        );
        period.feeChargesPaid = Math.min(
          period.feeChargesDue,
          period.feeChargesPaid + Math.max(0, paidFee),
        );
        period.complete =
          period.principalPaid >= period.principalDue &&
          period.interestPaid >= period.interestDue;
      }
    }

    const principalOutstanding = Math.max(
      0,
      periods.reduce(
        (sum: number, p: any) =>
          sum + Math.max(0, p.principalDue - p.principalPaid),
        0,
      ),
    );
    const interestOutstanding = Math.max(
      0,
      periods.reduce(
        (sum: number, p: any) =>
          sum + Math.max(0, p.interestDue - p.interestPaid),
        0,
      ),
    );
    const totalOutstanding = principalOutstanding + interestOutstanding;

    const now = new Date();
    const todayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    let daysInArrears = 0;
    const earliestUnpaid = periods.find((p: any) => !p.complete);
    if (earliestUnpaid && Array.isArray(earliestUnpaid.dueDate)) {
      const [y, m, d] = earliestUnpaid.dueDate.map(Number);
      const dueUtc = Date.UTC(y, m - 1, d);
      if (dueUtc < todayUtc) {
        daysInArrears = Math.floor((todayUtc - dueUtc) / 86_400_000);
      }
    }

    const transactions = completedPayments.map((payment: any, idx: number) => {
      const completedDate = payment.completedAt
        ? new Date(payment.completedAt)
        : new Date(payment.createdAt ?? disbursedAt);
      return {
        id: idx + 1,
        loanId,
        amount: Math.round(Number(payment.amount?.toString() ?? 0)),
        principalPortion: Math.round(
          Number(payment.principalAmount?.toString() ?? 0),
        ),
        interestPortion: Math.round(
          Number(payment.interestAmount?.toString() ?? 0),
        ),
        feeChargesPortion: Math.round(
          Number(payment.feeAmount?.toString() ?? 0),
        ),
        penaltyChargesPortion: Math.round(
          Number(payment.penaltyAmount?.toString() ?? 0),
        ),
        externalId: payment.idempotencyKey ?? payment.id,
        transactionDate: Number.isNaN(completedDate.getTime())
          ? disbursedDateStr
          : completedDate.toISOString().slice(0, 10),
        type: payment.type === 'EARLY_SETTLEMENT' ? 'foreclosure' : 'repayment',
      };
    });

    const isClosed =
      settledInDb || hasEarlySettlement || principalOutstanding <= 0;
    const totalInterestCharged = periods.reduce(
      (sum: number, p: any) => sum + p.interestDue,
      0,
    );
    const totalFeeChargesCharged = periods.reduce(
      (sum: number, p: any) => sum + p.feeChargesDue,
      0,
    );

    const hydratedLoan = {
      id: loanId,
      loanId,
      accountNo: loanDoc.referenceCode ?? loanId,
      loanAccountNo: loanDoc.referenceCode ?? loanId,
      externalId: loanDoc.id,
      principal,
      interestRatePerPeriod: monthlyRate,
      disbursementDate: disbursedDateStr,
      timeline: {
        actualDisbursementDate: [
          disbursedAt.getUTCFullYear(),
          disbursedAt.getUTCMonth() + 1,
          disbursedAt.getUTCDate(),
        ],
      },
      summary: {
        daysInArrears,
        principalOutstanding,
        interestOutstanding,
        totalOutstanding,
      },
      repaymentSchedule: {
        ...baseSchedule,
        totalPrincipalExpected: principal,
        totalInterestCharged,
        totalFeeChargesCharged,
        totalFeeChargesDue: totalFeeChargesCharged,
        totalRepaymentExpected:
          principal + totalInterestCharged + totalFeeChargesCharged,
        periods,
      },
      loanCharges: [],
      transactions,
      status: isClosed
        ? {
            id: 600,
            code: 'loanStatusType.closed.obligations.met',
            value: 'Closed (obligations met)',
          }
        : {
            id: 300,
            code: 'loanStatusType.active',
            value: 'Active',
          },
    };

    (
      this.client as unknown as {
        hydrateLoan: (id: string, data: Record<string, unknown>) => void;
      }
    ).hydrateLoan(loanId, hydratedLoan);

    return this.client.getLoan(loanId);
  }

  createLoanReschedule(
    input: Parameters<FineractClientApi['createLoanReschedule']>[0],
  ) {
    return this.client.createLoanReschedule(input);
  }

  getLoanReschedule(requestId: string) {
    return this.client.getLoanReschedule(requestId);
  }
  previewLoanReschedule(requestId: string) {
    return this.client.previewLoanReschedule(requestId);
  }
  approveLoanReschedule(requestId: string, approvedOnDate: string) {
    return this.client.approveLoanReschedule(requestId, approvedOnDate);
  }
  rejectLoanReschedule(requestId: string, rejectedOnDate: string) {
    return this.client.rejectLoanReschedule(requestId, rejectedOnDate);
  }

  getLoanRescheduleReasonId(): number {
    const configured = this.config?.get<string>(
      'integrations.fineractLoanRescheduleReasonId',
    );
    if (configured && Number.isInteger(Number(configured)))
      return Number(configured);
    if (this.isDevelopmentProvider()) return 1;
    throw new Error('FINERACT_LOAN_RESCHEDULE_REASON_ID is not configured');
  }

  async approveLoan(loanId: string, input: any) {
    return this.client.approveLoan(loanId, input);
  }

  async disburseLoan(loanId: string, input: any) {
    return this.client.disburseLoan(loanId, input);
  }

  async repayLoan(loanId: string, input: any) {
    await this.ensureDevelopmentLoanHydrated(loanId);
    return this.client.repayLoan(loanId, input);
  }

  async getLoanForeclosureTemplate(
    loanId: string,
    input: { transactionDate: string },
  ) {
    await this.ensureDevelopmentLoanHydrated(loanId);
    return this.client.getLoanForeclosureTemplate(loanId, input);
  }

  async forecloseLoan(
    loanId: string,
    input: { transactionDate: string; externalId?: string },
  ) {
    await this.ensureDevelopmentLoanHydrated(loanId);
    return this.client.forecloseLoan(loanId, input);
  }

  async listLoanTransactions(
    loanId: string,
  ): Promise<FineractLoanTransaction[]> {
    await this.ensureDevelopmentLoanHydrated(loanId);
    return this.client.listLoanTransactions(loanId);
  }

  async listLoanCharges(loanId: string): Promise<FineractLoanCharge[]> {
    await this.ensureDevelopmentLoanHydrated(loanId);
    return this.client.listLoanCharges(loanId);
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
    await this.ensureDevelopmentLoanHydrated(loanId);
    return this.client.createLoanCharge(loanId, input);
  }

  getOverdueChargeId(): string | null {
    const configured = this.config?.get<string>(
      'integrations.fineractOverdueChargeId',
    );
    if (configured) return configured;
    return this.isDevelopmentProvider() ? '2' : null;
  }
}
