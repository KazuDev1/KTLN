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

  private readonly clientResolutionInFlight = new Map<string, Promise<any>>();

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

  listClients() {
    return this.client.listClients();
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
    if (this.config?.get<string>('integrations.fineractProvider') === 'development') {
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
    if (this.config?.get<string>('integrations.fineractProvider') === 'development') {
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
    return this.client.getLoan(loanId);
  }

  createLoanReschedule(input: Parameters<FineractClientApi['createLoanReschedule']>[0]) {
    return this.client.createLoanReschedule(input);
  }

  getLoanReschedule(requestId: string) { return this.client.getLoanReschedule(requestId); }
  previewLoanReschedule(requestId: string) { return this.client.previewLoanReschedule(requestId); }
  approveLoanReschedule(requestId: string, approvedOnDate: string) {
    return this.client.approveLoanReschedule(requestId, approvedOnDate);
  }
  rejectLoanReschedule(requestId: string, rejectedOnDate: string) {
    return this.client.rejectLoanReschedule(requestId, rejectedOnDate);
  }

  getLoanRescheduleReasonId(): number {
    const configured = this.config?.get<string>('integrations.fineractLoanRescheduleReasonId');
    if (configured && Number.isInteger(Number(configured))) return Number(configured);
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
    return this.client.repayLoan(loanId, input);
  }

  getLoanForeclosureTemplate(loanId: string, input: { transactionDate: string }) {
    return this.client.getLoanForeclosureTemplate(loanId, input);
  }

  forecloseLoan(
    loanId: string,
    input: { transactionDate: string; externalId?: string },
  ) {
    return this.client.forecloseLoan(loanId, input);
  }

  listLoanTransactions(loanId: string): Promise<FineractLoanTransaction[]> {
    return this.client.listLoanTransactions(loanId);
  }

  listLoanCharges(loanId: string): Promise<FineractLoanCharge[]> {
    return this.client.listLoanCharges(loanId);
  }

  createLoanCharge(
    loanId: string,
    input: {
      chargeId: string;
      amount: number;
      dueDate: string;
      externalId: string;
      expectedInstallmentNumber?: number;
    },
  ): Promise<FineractLoanCharge> {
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
