import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FINERACT_CLIENT } from '@integrations/integration.types';
import type { FineractClientApi } from '@integrations/integration.types';
import { FineractClientMapping } from './schemas/fineract-client.schema';
import { User } from '@modules/users/schemas/user.schema';

@Injectable()
export class FineractService {
  constructor(
    @Inject(FINERACT_CLIENT) private readonly client: FineractClientApi,
    @InjectModel(FineractClientMapping.name)
    private readonly mappings: Model<FineractClientMapping>,
    @InjectModel(User.name) private readonly users: Model<User>,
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

  createSavingsAccount(input: { clientId: string; productId: string }) {
    return this.client.createSavingsAccount(input);
  }

  approveSavingsAccount(accountId: string) {
    return this.client.approveSavingsAccount(accountId);
  }

  activateSavingsAccount(accountId: string) {
    return this.client.activateSavingsAccount(accountId);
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

  async approveLoan(loanId: string, input: any) {
    return this.client.approveLoan(loanId, input);
  }

  async disburseLoan(loanId: string, input: any) {
    return this.client.disburseLoan(loanId, input);
  }

  async repayLoan(loanId: string, input: any) {
    return this.client.repayLoan(loanId, input);
  }
}
