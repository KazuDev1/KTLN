import { Injectable } from '@nestjs/common';
import { createLogger } from '@common/logger';
import { ConfigService } from '@nestjs/config';
import {
  CreateFineractClientInput,
  FineractClient,
  FineractClientApi,
  FineractCharge,
  FineractLoanProduct,
  FineractLoanCharge,
  FineractLoanSchedule,
  FineractLoanTransaction,
  FineractSavingsAccount,
  FineractSavingsProduct,
  FineractSavingsTransferInput,
  FineractSavingsTransferResult,
} from './integration.types';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

interface FineractClientResponse {
  accountNo?: string;
  clientId?: number;
  resourceId?: number;
}
interface FineractClientSummary {
  accountNo?: string;
  active?: boolean;
  activationDate?: string;
  externalId?: string;
  id: number;
  mobileNo?: string;
  officeId?: number;
  status?: { value?: string };
}
interface FineractListResponse<T> {
  pageItems?: T[];
  totalFilteredRecords?: number;
}
interface FineractSavingsProductSummary {
  active?: boolean;
  currencyCode?: string;
  id: number;
  name?: string;
  shortName?: string;
  currency?: { code?: string };
  status?: { value?: string };
}
interface FineractSavingsAccountResponse {
  resourceId?: number;
  savingsId?: number;
}
interface FineractSavingsAccountSummary {
  accountNo?: string;
  active?: boolean;
  availableBalance?: number;
  balance?: number;
  clientId?: number;
  currency?: { code?: string };
  currencyCode?: string;
  id: number;
  productId?: number;
  savingsProductId?: number;
  status?: { value?: string };
  summary?: {
    accountBalance?: number;
    availableBalance?: number;
    currency?: { code?: string };
    totalDeposits?: number;
    totalWithdrawals?: number;
  };
}
interface FineractChargeSummary {
  active?: boolean;
  amount?: number;
  chargeAppliesTo?: { code?: string; value?: string };
  chargeCalculationType?: { value?: string };
  chargeTimeType?: { value?: string };
  currency?: { code?: string };
  id: number;
  name?: string;
  penalty?: boolean;
}

function parseFineractDateText(value: string): Date | null {
  const match = /^\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*$/.exec(value);
  if (!match) return null;
  const month = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ].findIndex((item) => item.toLowerCase() === match[2].toLowerCase());
  if (month < 0) return null;
  const result = new Date(Date.UTC(Number(match[3]), month, Number(match[1])));
  return Number.isNaN(result.getTime()) ? null : result;
}

function formatFineractDateText(value: Date): string {
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${value.getUTCDate()} ${months[value.getUTCMonth()]} ${value.getUTCFullYear()}`;
}

function providerPeriodWithPenaltyDelta(
  beforeLoan: any,
  afterLoan: any,
  amount: number,
): number | undefined {
  const before = new Map<number, number>(
    (beforeLoan?.repaymentSchedule?.periods ?? [])
      .filter((period: any) => Number(period.period) > 0)
      .map((period: any) => [
        Number(period.period),
        Number(period.penaltyChargesDue ?? 0),
      ]),
  );
  const candidates = (afterLoan?.repaymentSchedule?.periods ?? [])
    .filter((period: any) => Number(period.period) > 0)
    .map((period: any) => ({
      installmentNumber: Number(period.period),
      delta: Math.max(
        0,
        Number(period.penaltyChargesDue ?? 0) -
          (before.get(Number(period.period)) ?? 0),
      ),
    }))
    .filter((item: any) => item.delta >= Math.round(Number(amount)));
  if (!candidates.length) return undefined;
  candidates.sort(
    (a: any, b: any) =>
      b.delta - a.delta || a.installmentNumber - b.installmentNumber,
  );
  return candidates[0].installmentNumber;
}
@Injectable()
export class FineractHttpClient implements FineractClientApi {
  private readonly logger = createLogger(FineractHttpClient);

  private _cachedToken: string | null = null;
  private _tokenExpiresAt: number = 0;

  constructor(private readonly config: ConfigService) {}

  async calculateLoanSchedule(input: any): Promise<FineractLoanSchedule> {
    const response = await fetch(
      `${this.baseUrl()}/loans?command=calculateLoanSchedule&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify(input),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (response.status === 400) {
      await response.text().catch(() => '');
      this.logger.error('[Fineract schedule validation] [redacted]');
      throw new AppException(ErrorCode.FINERACT_SCHEDULE_VALIDATION_FAILED);
    }
    if (!response.ok) {
      const errorText = await response.text();
      throw this.unavailable(`Cannot calculate loan schedule. ${errorText}`);
    }
    return (await response.json()) as FineractLoanSchedule;
  }

  async activateClient(
    clientId: string,
    activationDate?: string,
  ): Promise<FineractClient> {
    const response = await fetch(
      `${this.baseUrl()}/clients/${encodeURIComponent(clientId)}?command=activate&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify({
          activationDate: activationDate ?? this.today(),
          dateFormat: 'yyyy-MM-dd',
          locale: 'en',
        }),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok)
      throw this.unavailable('KhÃ´ng thá»ƒ kích hoạt Fineract client');
    return {
      activatedAt: new Date(),
      id: clientId,
      status: 'ACTIVE',
    };
  }
  async createSavingsAccount(input: {
    clientId: string;
    productId: string;
    initialBalance?: number;
  }): Promise<FineractSavingsAccount> {
    const response = await fetch(
      `${this.baseUrl()}/savingsaccounts?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify({
          clientId: Number(input.clientId),
          dateFormat: 'yyyy-MM-dd',
          locale: 'en',
          productId: Number(input.productId),
          submittedOnDate: this.today(),
        }),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok)
      throw this.unavailable('KhÃ´ng thá»ƒ tạo Fineract savings account');
    const created = (await response.json()) as FineractSavingsAccountResponse;
    const id = created.savingsId ?? created.resourceId;
    if (!id) throw this.unavailable('Fineract không trả về savings account ID');
    return { id: String(id), productId: input.productId };
  }

  async approveSavingsAccount(
    accountId: string,
  ): Promise<FineractSavingsAccount> {
    const response = await fetch(
      `${this.baseUrl()}/savingsaccounts/${encodeURIComponent(accountId)}?command=approve&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify({
          approvedOnDate: this.today(),
          dateFormat: 'yyyy-MM-dd',
          locale: 'en',
        }),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok)
      throw this.unavailable('Không thể approve Fineract savings account');
    return this.mapSavingsAccount(
      (await response.json()) as FineractSavingsAccountSummary,
      accountId,
    );
  }

  async activateSavingsAccount(
    accountId: string,
  ): Promise<FineractSavingsAccount> {
    const response = await fetch(
      `${this.baseUrl()}/savingsaccounts/${encodeURIComponent(accountId)}?command=activate&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify({
          activatedOnDate: this.today(),
          dateFormat: 'yyyy-MM-dd',
          locale: 'en',
        }),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok)
      throw this.unavailable('Không thể activate Fineract savings account');
    return this.mapSavingsAccount(
      (await response.json()) as FineractSavingsAccountSummary,
      accountId,
    );
  }

  async transferSavingsFunds(
    input: FineractSavingsTransferInput,
  ): Promise<FineractSavingsTransferResult> {
    const existing = await this.findSavingsTransfer(input);
    if (existing) return existing;

    const officeId = this.required('FINERACT_DEFAULT_OFFICE_ID');
    const response = await fetch(
      `${this.baseUrl()}/accounttransfers?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify({
          dateFormat: 'yyyy-MM-dd',
          fromAccountId: input.fromSavingsAccountId,
          fromAccountType: 2,
          fromClientId: input.fromClientId,
          fromOfficeId: officeId,
          locale: 'en',
          toAccountId: input.toSavingsAccountId,
          toAccountType: 2,
          toClientId: input.toClientId,
          toOfficeId: officeId,
          transferAmount: String(input.amount),
          transferDate: input.transactionDate,
          transferDescription: input.externalReference,
        }),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      // A definitive provider balance rejection is safe to release; network or
      // unknown failures still require reference reconciliation.
      if (response.status === 403 || response.status === 400) {
        try {
          const body = JSON.parse(errorText) as {
            errors?: { userMessageGlobalisationCode?: string }[];
          };
          if (
            body.errors?.some(
              (error) =>
                error.userMessageGlobalisationCode ===
                'error.msg.savingsaccount.transaction.insufficient.account.balance',
            )
          ) {
            throw new AppException(ErrorCode.INSUFFICIENT_FUNDS);
          }
        } catch (error) {
          if (error instanceof AppException) throw error;
        }
      }
      throw this.unavailable(
        `Không thể chuyển tiền trong Fineract${errorText ? `: ${errorText.slice(0, 300)}` : ''}`,
      );
    }
    const result = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const reference = this.firstString(
      result.resourceId,
      result.entityId,
      result.transactionId,
      result.id,
    );
    return {
      providerReference: reference,
      transactionId: reference,
    };
  }

  async findSavingsTransfer(
    input: Pick<
      FineractSavingsTransferInput,
      | 'fromSavingsAccountId'
      | 'toSavingsAccountId'
      | 'amount'
      | 'externalReference'
    >,
  ): Promise<FineractSavingsTransferResult | null> {
    const pageSize = 200;
    let offset = 0;
    while (true) {
      const response = await fetch(
        `${this.baseUrl()}/accounttransfers?limit=${pageSize}&offset=${offset}&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
        { headers: await this.headers() },
      );
      if (!response.ok) {
        throw this.unavailable('Unable to query Fineract account transfers');
      }
      const data = (await response
        .json()
        .catch(() => ({}))) as FineractListResponse<Record<string, any>>;
      const pageItems = data.pageItems ?? [];
      const transfer = pageItems.find((item) => {
        const description = String(
          item.transferDescription ?? item.description ?? '',
        );
        const amount = Number(item.transferAmount ?? item.amount ?? 0);
        const fromId = this.nestedAccountId(
          item.fromAccount,
          item.fromSavingsAccount,
        );
        const toId = this.nestedAccountId(
          item.toAccount,
          item.toSavingsAccount,
        );
        return (
          description === input.externalReference &&
          amount === input.amount &&
          (!fromId || fromId === input.fromSavingsAccountId) &&
          (!toId || toId === input.toSavingsAccountId)
        );
      });
      if (transfer) {
        const reference = this.firstString(
          transfer.id,
          transfer.resourceId,
          transfer.entityId,
        );
        if (reference) {
          return { providerReference: reference, transactionId: reference };
        }
      }
      if (
        pageItems.length < pageSize ||
        (data.totalFilteredRecords != null &&
          offset + pageItems.length >= data.totalFilteredRecords)
      ) {
        return null;
      }
      offset += pageItems.length;
    }
  }

  async getSavingsAccount(
    accountId: string,
  ): Promise<FineractSavingsAccount | null> {
    const response = await fetch(
      `${this.baseUrl()}/savingsaccounts/${encodeURIComponent(accountId)}?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (response.status === 404) return null;
    if (!response.ok)
      throw this.unavailable('Không thể truy vấn Fineract savings account');
    return this.mapSavingsAccount(
      (await response.json()) as FineractSavingsAccountSummary,
      accountId,
    );
  }

  async createClient(
    input: CreateFineractClientInput,
  ): Promise<FineractClient> {
    const [firstname, ...otherNames] = input.fullName.trim().split(/\s+/);
    const response = await fetch(
      `${this.baseUrl()}/clients?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify({
          active: false,
          dateFormat: 'yyyy-MM-dd',
          externalId: input.externalId,
          firstname,
          legalFormId: Number(this.required('FINERACT_DEFAULT_LEGAL_FORM_ID')),
          lastname: otherNames.join(' ') || firstname,
          locale: 'en',
          mobileNo: input.phoneNumber,
          officeId: Number(this.required('FINERACT_DEFAULT_OFFICE_ID')),
          ...(input.submittedOnDate
            ? { submittedOnDate: input.submittedOnDate }
            : {}),
          ...(input.dateOfBirth
            ? { dateOfBirth: input.dateOfBirth.toISOString().slice(0, 10) }
            : {}),
        }),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok) throw this.unavailable('Không thể tạo Fineract client');
    const created = (await response.json()) as FineractClientResponse;
    const id = created.clientId ?? created.resourceId;
    if (!id) throw this.unavailable('Fineract không trả về client ID');
    return {
      accountNo: created.accountNo,
      activatedAt: null,
      externalId: input.externalId,
      id: String(id),
      officeId: Number(this.required('FINERACT_DEFAULT_OFFICE_ID')),
      status: 'PENDING',
    };
  }

  async findClientByExternalId(
    externalId: string,
  ): Promise<FineractClient | null> {
    const response = await fetch(
      `${this.baseUrl()}/clients?externalId=${encodeURIComponent(externalId)}&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok)
      throw this.unavailable('Không thể truy vấn Fineract client');
    const data =
      (await response.json()) as FineractListResponse<FineractClientSummary>;
    const client = data.pageItems?.[0];
    return client
      ? {
          accountNo: client.accountNo,
          activatedAt: client.activationDate
            ? new Date(client.activationDate)
            : null,
          externalId: client.externalId,
          id: String(client.id),
          officeId: client.officeId ?? null,
          status:
            client.status?.value ?? (client.active ? 'ACTIVE' : 'PENDING'),
          phoneNumber: client.mobileNo,
        }
      : null;
  }

  async getClientById(clientId: string): Promise<FineractClient | null> {
    const response = await fetch(
      `${this.baseUrl()}/clients/${encodeURIComponent(clientId)}?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (response.status === 404) return null;
    if (!response.ok)
      throw this.unavailable('Không thể truy vấn Fineract client');
    const client = (await response.json()) as FineractClientSummary;
    return {
      accountNo: client.accountNo,
      activatedAt: client.activationDate
        ? new Date(client.activationDate)
        : null,
      externalId: client.externalId,
      id: String(client.id),
      officeId: client.officeId ?? null,
      status: client.status?.value ?? (client.active ? 'ACTIVE' : 'PENDING'),
      phoneNumber: client.mobileNo,
    };
  }

  async findClientByPhoneNumber(
    phoneNumber: string,
  ): Promise<FineractClient | null> {
    const response = await fetch(
      `${this.baseUrl()}/clients?limit=2000&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok)
      throw this.unavailable('Không thể truy vấn Fineract clients');
    const data =
      (await response.json()) as FineractListResponse<FineractClientSummary>;
    const client = data.pageItems?.find(
      (item) => item.mobileNo === phoneNumber,
    );
    return client
      ? {
          accountNo: client.accountNo,
          activatedAt: client.activationDate
            ? new Date(client.activationDate)
            : null,
          externalId: client.externalId,
          id: String(client.id),
          officeId: client.officeId ?? null,
          phoneNumber: client.mobileNo,
          status:
            client.status?.value ?? (client.active ? 'ACTIVE' : 'PENDING'),
        }
      : null;
  }

  async verifySavingsAccountOwnership(
    clientId: string,
    accountId: string,
  ): Promise<boolean> {
    const response = await fetch(
      `${this.baseUrl()}/savingsaccounts/${encodeURIComponent(accountId)}?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok) return false;
    const account = (await response.json()) as FineractSavingsAccountSummary;
    return String(account.clientId) === clientId;
  }

  async findSavingsAccount(
    clientId: string,
    productId: string,
  ): Promise<FineractSavingsAccount | null> {
    const response = await fetch(
      `${this.baseUrl()}/savingsaccounts?limit=2000&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok)
      throw this.unavailable('KhÃ´ng thể truy vấn Fineract savings account');
    const data =
      (await response.json()) as FineractListResponse<FineractSavingsAccountSummary>;
    const account = data.pageItems?.find(
      (item) =>
        String(item.clientId) === clientId &&
        String(item.productId ?? item.savingsProductId) === productId,
    );
    return account
      ? {
          accountNo: account.accountNo,
          active: account.active,
          availableBalance:
            account.summary?.availableBalance ?? account.availableBalance ?? 0,
          balance: account.summary?.accountBalance ?? account.balance ?? 0,
          clientId: account.clientId ? String(account.clientId) : undefined,
          id: String(account.id),
          productId,
          status: account.status?.value,
          currencyCode:
            account.summary?.currency?.code ??
            account.currency?.code ??
            account.currencyCode,
        }
      : null;
  }

  async listSavingsProducts(options?: {
    signal?: AbortSignal;
  }): Promise<FineractSavingsProduct[]> {
    const response = await fetch(
      `${this.baseUrl()}/savingsproducts?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers(), signal: options?.signal },
    );
    if (!response.ok)
      throw this.unavailable('KhÃ´ng thể tải Fineract savings products');
    const data = (await response.json()) as
      | FineractSavingsProductSummary[]
      | FineractListResponse<FineractSavingsProductSummary>;
    const products = Array.isArray(data) ? data : (data.pageItems ?? []);
    return products
      .filter(
        (product) =>
          product.active !== false && product.status?.value !== 'Closed',
      )
      .map((product) => ({
        active: product.active !== false && product.status?.value !== 'Closed',
        currencyCode: product.currency?.code ?? product.currencyCode,
        id: String(product.id),
        name: product.name ?? `Savings product ${product.id}`,
        shortName: product.shortName,
      }));
  }

  async listSavingsAccounts(): Promise<FineractSavingsAccount[]> {
    const response = await fetch(
      `${this.baseUrl()}/savingsaccounts?limit=2000&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok)
      throw this.unavailable('Không thể tải Fineract savings accounts');
    const data =
      (await response.json()) as FineractListResponse<FineractSavingsAccountSummary>;
    return (data.pageItems ?? []).map((account) =>
      this.mapSavingsAccount(account, String(account.id)),
    );
  }

  private mapSavingsAccount(
    account: FineractSavingsAccountSummary,
    fallbackId: string,
  ): FineractSavingsAccount {
    return {
      accountNo: account.accountNo,
      active: account.active,
      availableBalance:
        account.summary?.availableBalance ?? account.availableBalance ?? 0,
      balance: account.summary?.accountBalance ?? account.balance ?? 0,
      clientId: account.clientId ? String(account.clientId) : undefined,
      currencyCode:
        account.summary?.currency?.code ??
        account.currency?.code ??
        account.currencyCode,
      id: String(account.id ?? fallbackId),
      productId: String(account.productId ?? account.savingsProductId ?? ''),
      status: account.status?.value,
    };
  }

  private firstString(...values: unknown[]): string | undefined {
    const value = values.find(
      (candidate) => candidate !== undefined && candidate !== null,
    );
    return value === undefined ? undefined : String(value);
  }

  private nestedAccountId(...values: unknown[]): string | undefined {
    for (const value of values) {
      if (typeof value === 'string' || typeof value === 'number') {
        return String(value);
      }
      if (value && typeof value === 'object') {
        const candidate = (value as Record<string, unknown>).id;
        if (candidate !== undefined && candidate !== null)
          return String(candidate);
      }
    }
    return undefined;
  }

  async listLoanProducts(options?: {
    signal?: AbortSignal;
  }): Promise<FineractLoanProduct[]> {
    const response = await fetch(
      `${this.baseUrl()}/loanproducts?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers(), signal: options?.signal },
    );
    if (!response.ok)
      throw this.unavailable('Không thể tải Fineract loan products');
    const products = (await response.json()) as FineractLoanProduct[];
    return products.filter(
      (product) => product.status === 'loanProduct.active',
    );
  }

  async listCharges(): Promise<FineractCharge[]> {
    const response = await fetch(
      `${this.baseUrl()}/charges?limit=2000&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok) throw this.unavailable('Không thể tải Fineract charges');
    const data = (await response.json()) as
      FineractChargeSummary[] | FineractListResponse<FineractChargeSummary>;
    const charges = Array.isArray(data) ? data : (data.pageItems ?? []);
    return charges.map((charge) => ({
      active: charge.active,
      amount: charge.amount,
      chargeCalculationType: charge.chargeCalculationType?.value,
      chargeTimeType: charge.chargeTimeType?.value,
      currencyCode: charge.currency?.code,
      id: String(charge.id),
      name: charge.name,
      penalty: charge.penalty,
      chargeAppliesTo:
        charge.chargeAppliesTo?.value ?? charge.chargeAppliesTo?.code,
    }));
  }

  async createLoan(
    input: any,
  ): Promise<{ loanId: number; loanAccountNo: string; resourceId?: number }> {
    const response = await fetch(
      `${this.baseUrl()}/loans?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify(input),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw this.unavailable(`Cannot create Fineract loan. ${errorText}`);
    }
    return (await response.json()) as {
      loanId: number;
      loanAccountNo: string;
      resourceId?: number;
    };
  }

  async createLoanReschedule(input: any): Promise<{ resourceId: string }> {
    const {
      correlationKey: _correlationKey,
      proposedSchedule: _proposedSchedule,
      ...payload
    } = input;
    const response = await fetch(
      `${this.baseUrl()}/rescheduleloans?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        method: 'POST',
        headers: await this.headers(),
        body: JSON.stringify({
          ...payload,
          locale: 'en',
          dateFormat: 'yyyy-MM-dd',
        }),
      },
    );
    if (!response.ok)
      throw this.unavailable(
        `Cannot create Fineract reschedule request. ${await response.text()}`,
      );
    const result = (await response.json()) as { resourceId: number | string };
    return { resourceId: String(result.resourceId) };
  }

  private async loanRescheduleCommand(
    requestId: string,
    command?: string,
    body?: Record<string, unknown>,
  ) {
    const commandQuery = command
      ? `&command=${encodeURIComponent(command)}`
      : '';
    const response = await fetch(
      `${this.baseUrl()}/rescheduleloans/${encodeURIComponent(requestId)}?tenantIdentifier=${encodeURIComponent(this.tenant())}${commandQuery}`,
      {
        method: body ? 'POST' : 'GET',
        headers: await this.headers(),
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    if (!response.ok)
      throw this.unavailable(
        `Fineract reschedule command failed. ${await response.text()}`,
      );
    return response.json();
  }

  getLoanReschedule(requestId: string) {
    return this.loanRescheduleCommand(requestId);
  }
  previewLoanReschedule(requestId: string) {
    return this.loanRescheduleCommand(requestId, 'previewLoanReschedule');
  }
  approveLoanReschedule(requestId: string, approvedOnDate: string) {
    return this.loanRescheduleCommand(requestId, 'approve', {
      approvedOnDate,
      locale: 'en',
      dateFormat: 'yyyy-MM-dd',
    });
  }
  rejectLoanReschedule(requestId: string, rejectedOnDate: string) {
    return this.loanRescheduleCommand(requestId, 'reject', {
      rejectedOnDate,
      locale: 'en',
      dateFormat: 'yyyy-MM-dd',
    });
  }

  async findLoanByExternalId(externalId: string): Promise<{
    id: number;
    accountNo: string;
    status: any;
    principal?: number;
    timeline?: any;
    summary?: { principalOutstanding?: number };
  } | null> {
    const response = await fetch(
      `${this.baseUrl()}/loans?externalId=${encodeURIComponent(externalId)}&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok) {
      throw this.unavailable('Cannot query Fineract loan');
    }
    const data = (await response.json()) as FineractListResponse<{
      id: number;
      accountNo: string;
      status: any;
      principal?: number;
      timeline?: any;
      summary?: { principalOutstanding?: number };
    }>;
    return data.pageItems?.[0] ?? null;
  }

  async getLoan(
    loanId: string,
    options?: { signal?: AbortSignal },
  ): Promise<{
    id: number;
    accountNo: string;
    status: any;
    principal?: number;
    timeline?: any;
    summary?: { principalOutstanding?: number; daysInArrears?: number };
    repaymentSchedule?: any;
  } | null> {
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}?associations=repaymentSchedule&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers(), signal: options?.signal },
    );
    if (!response.ok) {
      if (response.status === 404) return null;
      throw this.unavailable('Cannot get Fineract loan details');
    }
    return (await response.json()) as {
      id: number;
      accountNo: string;
      status: any;
      principal?: number;
      timeline?: any;
      summary?: { principalOutstanding?: number; daysInArrears?: number };
      repaymentSchedule?: any;
    };
  }

  async approveLoan(
    loanId: string,
    input: {
      approvedOnDate: string;
      approvedLoanAmount: number;
      expectedDisbursementDate: string;
    },
  ): Promise<any> {
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}?command=approve&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        body: JSON.stringify({
          ...input,
          dateFormat: 'dd MMMM yyyy',
          locale: 'en',
        }),
        headers: await this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw this.unavailable(`Cannot approve Fineract loan. ${errorText}`);
    }
    return response.json();
  }

  async disburseLoan(
    loanId: string,
    input: {
      actualDisbursementDate: string;
      transactionAmount: number;
      externalId?: string;
    },
  ): Promise<any> {
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}?command=disburse&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        method: 'POST',
        headers: await this.headers(),
        body: JSON.stringify({
          ...input,
          dateFormat: 'dd MMMM yyyy',
          locale: 'en',
        }),
      },
    );
    if (!response.ok) {
      throw this.unavailable('Cannot disburse Fineract loan');
    }
    return response.json();
  }

  async repayLoan(
    loanId: string,
    input: {
      transactionDate: string;
      transactionAmount: number;
      externalId?: string;
    },
  ): Promise<any> {
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}/transactions?command=repayment&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        method: 'POST',
        headers: await this.headers(),
        body: JSON.stringify({
          ...input,
          dateFormat: 'dd MMMM yyyy',
          locale: 'en',
        }),
      },
    );
    if (!response.ok) {
      throw this.unavailable('Cannot repay Fineract loan');
    }
    return response.json();
  }

  async getLoanForeclosureTemplate(
    loanId: string,
    input: { transactionDate: string },
  ): Promise<any> {
    const query = new URLSearchParams({
      command: 'foreclosure',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
      tenantIdentifier: this.tenant(),
      transactionDate: input.transactionDate,
    });
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}/transactions/template?${query.toString()}`,
      { headers: await this.headers() },
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw this.unavailable(
        `Cannot calculate Fineract foreclosure quote. ${errorText}`,
      );
    }
    return response.json();
  }

  async forecloseLoan(
    loanId: string,
    input: { transactionDate: string; externalId?: string },
  ): Promise<any> {
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}/transactions?command=foreclosure&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        method: 'POST',
        headers: await this.headers(),
        body: JSON.stringify({
          ...input,
          dateFormat: 'dd MMMM yyyy',
          locale: 'en',
        }),
      },
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw this.unavailable(`Cannot foreclose Fineract loan. ${errorText}`);
    }
    return response.json();
  }

  async listLoanTransactions(
    loanId: string,
  ): Promise<FineractLoanTransaction[]> {
    const items: FineractLoanTransaction[] = [];
    let page = 0;
    do {
      const response = await fetch(
        `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}/transactions?tenantIdentifier=${encodeURIComponent(this.tenant())}&page=${page}`,
        { headers: await this.headers() },
      );
      if (!response.ok)
        throw this.unavailable('Cannot query Fineract loan transactions');
      const data = (await response.json()) as
        | FineractLoanTransaction[]
        | {
            pageItems?: FineractLoanTransaction[];
            transactions?: FineractLoanTransaction[];
            content?: FineractLoanTransaction[];
            number?: number;
            totalPages?: number;
            last?: boolean;
          };
      if (Array.isArray(data)) return data;
      items.push(
        ...(data.content ?? data.pageItems ?? data.transactions ?? []),
      );
      if (
        !data.content ||
        data.last === true ||
        !Number.isSafeInteger(data.totalPages) ||
        page + 1 >= data.totalPages!
      )
        return items;
      // Fail closed if the provider ignores pagination rather than duplicating evidence.
      if (data.number !== page)
        throw this.unavailable('Fineract transaction pagination mismatch');
      page += 1;
    } while (true);
  }

  async listLoanCharges(loanId: string): Promise<FineractLoanCharge[]> {
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}/charges?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok)
      throw this.unavailable('Cannot query Fineract loan charges');
    const data = await response.json();
    const items = Array.isArray(data) ? data : (data.pageItems ?? []);
    return items.map((charge: any) => ({
      id: String(charge.id ?? charge.resourceId ?? ''),
      chargeId: String(charge.chargeId ?? ''),
      externalId: charge.externalId ?? charge.resourceExternalId ?? undefined,
      amount: Math.round(Number(charge.amount ?? 0)),
      amountPaid: Math.round(Number(charge.amountPaid ?? 0)),
      amountOutstanding: Math.round(Number(charge.amountOutstanding ?? 0)),
      dueDate: charge.dueDate ?? undefined,
      penalty: Boolean(charge.penalty),
    }));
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
    // Some local Fineract builds return only resourceId from POST and expose
    // an empty /loans/:id/charges collection. Keep a provider summary before
    // the write so the response can still be verified by an exact penalty
    // delta instead of trusting the request payload.
    const beforeLoan: any = await this.getLoan(loanId).catch(() => null);
    const beforePenalty = Number(
      beforeLoan?.summary?.penaltyChargesOutstanding ?? 0,
    );
    const canonicalDueDate = parseFineractDateText(input.dueDate);
    // Fineract treats a charge due exactly on an installment boundary as
    // belonging to the following period. Keep the domain dueDate canonical,
    // but submit the provider boundary date one day earlier and verify the
    // resulting repayment period below.
    const providerDueDate =
      input.expectedInstallmentNumber && canonicalDueDate
        ? formatFineractDateText(
            new Date(canonicalDueDate.getTime() - 86_400_000),
          )
        : input.dueDate;
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}/charges?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      {
        method: 'POST',
        headers: await this.headers(),
        body: JSON.stringify({
          chargeId: Number(input.chargeId),
          amount: String(input.amount),
          dueDate: providerDueDate,
          externalId: input.externalId,
          dateFormat: 'dd MMMM yyyy',
          locale: 'en',
        }),
      },
    );
    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      // Fineract enforces externalId uniqueness. A retry after a timeout may
      // therefore return 403 even though the original provider write won.
      // Re-read the provider summary and recover only when the duplicate
      // response and the already-observed penalty total are both present.
      if (/duplicate|already exists|external.?id/i.test(errorBody)) {
        const afterDuplicate: any = await this.getLoan(loanId).catch(
          () => null,
        );
        const afterPenalty = Number(
          afterDuplicate?.summary?.penaltyChargesOutstanding ?? 0,
        );
        if (
          Number.isFinite(afterPenalty) &&
          afterPenalty >= beforePenalty &&
          afterPenalty >= Number(input.amount)
        ) {
          return {
            id: `provider-external:${input.externalId}`,
            chargeId: input.chargeId,
            externalId: input.externalId,
            amount: Math.round(Number(input.amount)),
            amountPaid: 0,
            amountOutstanding: Math.round(Number(input.amount)),
            dueDate: input.dueDate,
            penalty: true,
            installmentNumber: providerPeriodWithPenaltyDelta(
              beforeLoan,
              afterDuplicate,
              input.amount,
            ),
          };
        }
      }
      throw this.unavailable('Cannot create Fineract overdue charge');
    }
    const result = await response.json();
    const afterLoan: any = await this.getLoan(loanId).catch(() => null);
    const providerInstallmentNumber = providerPeriodWithPenaltyDelta(
      beforeLoan,
      afterLoan,
      input.amount,
    );
    const responseAmount = Number(
      result.amount ?? result.chargeAmount ?? result.amountOutstanding,
    );
    // Fineract installations commonly return only resourceId from POST
    // /loans/:id/charges. Re-read the loan charges so reconciliation never
    // treats the request payload as provider-confirmed money.
    if (!Number.isFinite(responseAmount)) {
      const confirmed = await this.listLoanCharges(loanId);
      const providerCharge = confirmed.find(
        (charge) => charge.externalId === input.externalId,
      );
      if (!providerCharge) {
        const afterLoan: any = await this.getLoan(loanId).catch(() => null);
        const afterPenalty = Number(
          afterLoan?.summary?.penaltyChargesOutstanding ?? 0,
        );
        const requestedAmount = Math.round(Number(input.amount));
        if (
          Number.isFinite(afterPenalty) &&
          afterPenalty >= beforePenalty + requestedAmount
        ) {
          return {
            id: String(
              result.resourceId ??
                result.id ??
                `provider-external:${input.externalId}`,
            ),
            chargeId: input.chargeId,
            externalId: result.resourceExternalId ?? input.externalId,
            amount: requestedAmount,
            amountPaid: 0,
            amountOutstanding: requestedAmount,
            dueDate: input.dueDate,
            penalty: true,
            installmentNumber: providerInstallmentNumber,
          };
        }
        throw this.unavailable(
          'Fineract did not return the created overdue charge amount for verification',
        );
      }
      return providerCharge;
    }
    const normalizedAmount = Math.round(responseAmount);
    const normalizedOutstanding = Number.isFinite(
      Number(result.amountOutstanding),
    )
      ? Math.round(Number(result.amountOutstanding))
      : normalizedAmount;
    return {
      id: String(result.resourceId ?? result.id ?? ''),
      chargeId: input.chargeId,
      externalId: result.resourceExternalId ?? input.externalId,
      amount: normalizedAmount,
      amountPaid: 0,
      amountOutstanding: normalizedOutstanding,
      dueDate: input.dueDate,
      penalty: true,
      installmentNumber: providerInstallmentNumber,
    };
  }

  private async bearerToken(): Promise<string> {
    const now = Date.now();
    // Reuse cached token if still valid (with 60s buffer)
    if (this._cachedToken && now < this._tokenExpiresAt - 60_000) {
      return this._cachedToken;
    }
    const keycloakBase = this.required('KEYCLOAK_BASE_URL').replace(/\/$/, '');
    const realm = this.required('FINERACT_KEYCLOAK_REALM');
    const clientId = this.required('FINERACT_KEYCLOAK_CLIENT_ID');
    const username = this.required('FINERACT_USERNAME');
    const password = this.required('FINERACT_PASSWORD');
    const tokenUrl = `${keycloakBase}/realms/${encodeURIComponent(realm)}/protocol/openid-connect/token`;
    const body = new URLSearchParams({
      grant_type: 'password',
      client_id: clientId,
      username,
      password,
    });
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) {
      await response.text().catch(() => '');
      this.logger.error(
        '[Fineract OAuth] Cannot get token from Keycloak: [redacted] [redacted]',
      );
      throw this.unavailable('Không thể lấy OAuth token cho Fineract');
    }
    const data = (await response.json()) as {
      access_token: string;
      expires_in?: number;
    };
    this._cachedToken = data.access_token;
    this._tokenExpiresAt = now + (data.expires_in ?? 300) * 1000;
    return this._cachedToken;
  }

  private async headers(): Promise<Record<string, string>> {
    const authMode = this.config.get<string>(
      'integrations.fineractAuthMode',
      'basic',
    );
    if (authMode === 'oauth') {
      const token = await this.bearerToken();
      return {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Fineract-Platform-TenantId': this.tenant(),
      };
    }
    const credentials = Buffer.from(
      `${this.required('FINERACT_USERNAME')}:${this.required('FINERACT_PASSWORD')}`,
    ).toString('base64');
    return {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/json',
      'Fineract-Platform-TenantId': this.tenant(),
    };
  }
  private baseUrl(): string {
    return this.required('FINERACT_BASE_URL').replace(/\/$/, '');
  }
  private tenant(): string {
    return this.required('FINERACT_TENANT_ID');
  }
  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }
  private required(key: string): string {
    const value = process.env[key];
    if (!value) throw this.unavailable(`Thiếu cấu hình ${key}`);
    return value;
  }
  private unavailable(message: string): AppException {
    return new AppException(ErrorCode.FINERACT_UNAVAILABLE, { message });
  }
}
