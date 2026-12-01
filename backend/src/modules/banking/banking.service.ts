import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import type {
  FineractSavingsAccount,
  FineractSavingsProduct,
} from '@integrations/integration.types';
import { FineractService } from '@modules/fineract/fineract.service';
import { FineractSavingsAccountMapping } from './schemas/fineract-savings-account-mapping.schema';
import { LOCAL_TEST_CUSTOMER_EMAILS, LOCAL_TEST_OPENING_BALANCE, SIMULATED_BANK, SUPPORTED_BANKS } from './constants/banking.constants';
import { User } from '@modules/users/schemas/user.schema';

export interface BankAccountDto {
  id: string;
  bankCode: string;
  bankName: string;
  accountNoMasked: string;
  currency: string;
  status: string;
  isDefault: boolean;
  availableBalance: number;
  simulated: true;
}

@Injectable()
export class BankingService {
  private readonly linkInFlight = new Map<string, Promise<BankAccountDto>>();

  constructor(
    private readonly fineract: FineractService,
    @InjectModel(FineractSavingsAccountMapping.name)
    private readonly mappings: Model<FineractSavingsAccountMapping>,
    private readonly config?: ConfigService,
    @InjectModel(User.name)
    private readonly users?: Model<User>,
  ) {}

  listBanks() {
    return SUPPORTED_BANKS.map(({ code, name, simulated }) => ({
      code,
      name,
      simulated,
      available: true,
    }));
  }

  link(userId: string, bankCode: string): Promise<BankAccountDto> {
    if (bankCode !== SIMULATED_BANK.code)
      throw new AppException(ErrorCode.BANK_NOT_SUPPORTED);
    return this.ensureDefaultSavingsAccountForUser(userId);
  }

  ensureDefaultSavingsAccountForUser(userId: string): Promise<BankAccountDto> {
    const key = `${userId}:${SIMULATED_BANK.code}`;
    const inFlight = this.linkInFlight.get(key);
    if (inFlight) return inFlight;
    const operation = this.ensureDefaultSavingsAccountInternal(userId).finally(
      () => this.linkInFlight.delete(key),
    );
    this.linkInFlight.set(key, operation);
    return operation;
  }

  async listAccounts(userId: string): Promise<{ accounts: BankAccountDto[] }> {
    const mappings = await this.mappings.find({ userId }).lean().exec();
    const accounts: BankAccountDto[] = [];
    for (const mapping of mappings) {
      const core = await this.fineract
        .getSavingsAccount(mapping.fineractSavingsAccountId)
        .catch(() => null);
      if (!core) {
        if (this.config?.get<string>('integrations.fineractProvider') === 'development') {
          try {
            accounts.push(await this.ensureDefaultSavingsAccountForUser(userId));
          } catch {
            // Keep the existing list behavior when the development adapter is unavailable.
          }
        }
        continue;
      }
      accounts.push(await this.toDto(mapping, core));
    }
    return { accounts };
  }

  async getDefaultBankAccount(userId: string): Promise<BankAccountDto | null> {
    const result = await this.listAccounts(userId);
    const account =
      result.accounts.find((account) => account.isDefault) ??
      result.accounts[0] ??
      null;
    if (
      account ||
      this.config?.get<string>('integrations.fineractProvider') !== 'development'
    ) {
      return account;
    }

    // The development Fineract adapter is in-memory and is reset on restart.
    // Recreate/repair the persisted mapping transparently so users do not have
    // to link the simulated account again before making an investment.
    try {
      return await this.ensureDefaultSavingsAccountForUser(userId);
    } catch {
      return null;
    }
  }

  private async ensureDefaultSavingsAccountInternal(
    userId: string,
  ): Promise<BankAccountDto> {
    const client = await this.fineract.findClient(userId);
    if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
    const product = await this.resolveProduct();
    const mapping = await this.mappings
      .findOne({ userId, bankCode: SIMULATED_BANK.code })
      .lean()
      .exec();
    let account = mapping
      ? await this.fineract
          .getSavingsAccount(mapping.fineractSavingsAccountId)
          .catch(() => null)
      : null;
    if (
      !account ||
      account.productId !== product.id ||
      account.clientId !== client.id
    ) {
      account = await this.fineract.findSavingsAccount(client.id, product.id);
    }
    if (!account) {
      const user = await this.users?.findOne({ id: userId }).select('email primaryRole').lean().exec();
      const isLocalTestCustomer =
        (user?.primaryRole === 'BORROWER' && user.email === LOCAL_TEST_CUSTOMER_EMAILS.borrower) ||
        (user?.primaryRole === 'INVESTOR' && user.email === LOCAL_TEST_CUSTOMER_EMAILS.investor);
      const initialBalance = isLocalTestCustomer ? LOCAL_TEST_OPENING_BALANCE
        : user?.primaryRole === 'BORROWER' ? 0 : 100_000_000;
      account = await this.fineract.createSavingsAccount({
        clientId: client.id,
        ...(this.config?.get<string>('integrations.fineractProvider') === 'development'
          ? { initialBalance }
          : {}),
        productId: product.id,
      });
    }
    account = await this.ensureActive(account);
    if (account.active !== true && account.status?.toUpperCase() !== 'ACTIVE') {
      throw new AppException(ErrorCode.BANK_ACCOUNT_ACTIVATION_FAILED);
    }
    const saved = await this.persistMapping(
      userId,
      client.id,
      product,
      account,
    );
    return this.toDto(saved, account);
  }

  private async resolveProduct(): Promise<FineractSavingsProduct> {
    const products = await this.fineract.listSavingsProducts();
    const product = products.find(
      (candidate) =>
        candidate.active !== false &&
        candidate.shortName === SIMULATED_BANK.productShortName &&
        candidate.currencyCode === SIMULATED_BANK.currency,
    );
    if (!product)
      throw new AppException(ErrorCode.BANK_SAVINGS_PRODUCT_NOT_FOUND);
    return product;
  }

  private async ensureActive(
    account: FineractSavingsAccount,
  ): Promise<FineractSavingsAccount> {
    let current = await this.fineract
      .getSavingsAccount(account.id)
      .catch(() => account);
    const status = current?.status?.toUpperCase() ?? '';
    if (status.includes('PENDING') || status.includes('SUBMITTED')) {
      await this.fineract.approveSavingsAccount(account.id);
    }
    current = await this.fineract
      .getSavingsAccount(account.id)
      .catch(() => current);
    if (
      current?.active !== true &&
      current?.status?.toUpperCase() !== 'ACTIVE'
    ) {
      await this.fineract.activateSavingsAccount(account.id);
    }
    return (await this.fineract.getSavingsAccount(account.id)) ?? account;
  }

  private async persistMapping(
    userId: string,
    clientId: string,
    product: FineractSavingsProduct,
    account: FineractSavingsAccount,
  ): Promise<FineractSavingsAccountMapping> {
    const values = {
      accountNo: account.accountNo ?? account.id,
      bankCode: SIMULATED_BANK.code,
      bankName: SIMULATED_BANK.name,
      currency:
        account.currencyCode ?? product.currencyCode ?? SIMULATED_BANK.currency,
      fineractClientId: clientId,
      fineractProductId: product.id,
      fineractSavingsAccountId: account.id,
      isDefault: true,
      lastSyncedAt: new Date(),
      linkedAt: new Date(),
      provider: SIMULATED_BANK.provider,
      savingsProductId: product.id,
      status: 'ACTIVE',
    };
    try {
      return await this.mappings
        .findOneAndUpdate(
          { userId, bankCode: SIMULATED_BANK.code },
          { $set: values, $setOnInsert: { id: randomUUID() } },
          {
            returnDocument: 'after',
            upsert: true,
            runValidators: true,
          },
        )
        .lean()
        .exec();
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const existing = await this.mappings
        .findOne({ userId, bankCode: SIMULATED_BANK.code })
        .lean()
        .exec();
      if (!existing) throw new AppException(ErrorCode.BANK_ACCOUNT_LINK_FAILED);
      return existing;
    }
  }

  private async toDto(
    mapping: Pick<
      FineractSavingsAccountMapping,
      | 'fineractSavingsAccountId'
      | 'bankCode'
      | 'bankName'
      | 'currency'
      | 'isDefault'
      | 'status'
    >,
    account: FineractSavingsAccount,
  ): Promise<BankAccountDto> {
    const accountNo = account.accountNo ?? mapping.fineractSavingsAccountId;
    return {
      accountNoMasked: this.maskAccountNumber(accountNo),
      availableBalance: account.availableBalance ?? 0,
      bankCode: mapping.bankCode ?? SIMULATED_BANK.code,
      bankName: mapping.bankName ?? SIMULATED_BANK.name,
      currency:
        account.currencyCode ?? mapping.currency ?? SIMULATED_BANK.currency,
      id: mapping.fineractSavingsAccountId,
      isDefault: mapping.isDefault,
      simulated: true,
      status: account.status?.toUpperCase() ?? mapping.status,
    };
  }

  private maskAccountNumber(accountNo: string): string {
    const normalized = accountNo.trim();
    if (!normalized) return '****';
    if (normalized.length <= 4) return '*'.repeat(normalized.length);
    return `${'*'.repeat(Math.max(4, normalized.length - 4))}${normalized.slice(-4)}`;
  }
}
