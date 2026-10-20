import { Injectable } from '@nestjs/common';
import { createLogger } from '@common/logger';
import { ConfigService } from '@nestjs/config';
import {
  CreateFineractClientInput,
  CreateIdentityUserInput,
  EkycProviderClient,
  ExtractedEkycData,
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
  IdentityProviderClient,
  IdentityTokenSet,
  IdentityUser,
} from './integration.types';
import { ObjectStorageService } from './object-storage.service';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

interface KeycloakTokenResponse {
  access_token: string;
  expires_in?: number;
  refresh_expires_in?: number;
  refresh_token?: string;
  token_type?: string;
}
interface KeycloakUserRepresentation {
  id: string;
  username?: string;
}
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
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ].findIndex((item) => item.toLowerCase() === match[2].toLowerCase());
  if (month < 0) return null;
  const result = new Date(Date.UTC(Number(match[3]), month, Number(match[1])));
  return Number.isNaN(result.getTime()) ? null : result;
}

function formatFineractDateText(value: Date): string {
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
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
      .map((period: any) => [Number(period.period), Number(period.penaltyChargesDue ?? 0)]),
  );
  const candidates = (afterLoan?.repaymentSchedule?.periods ?? [])
    .filter((period: any) => Number(period.period) > 0)
    .map((period: any) => ({
      installmentNumber: Number(period.period),
      delta: Math.max(0, Number(period.penaltyChargesDue ?? 0) - (before.get(Number(period.period)) ?? 0)),
    }))
    .filter((item: any) => item.delta >= Math.round(Number(amount)));
  if (!candidates.length) return undefined;
  candidates.sort((a: any, b: any) => b.delta - a.delta || a.installmentNumber - b.installmentNumber);
  return candidates[0].installmentNumber;
}
interface PythonOcrPayload {
  result?: Record<string, unknown> & {
    data?: Record<string, unknown>;
    success?: boolean;
  };
}

interface PythonLivenessPayload {
  results?: {
    error?: string;
    face_matching?:
      boolean | { match_count?: number; matched?: boolean; total?: number };
    liveness?: boolean | { is_live?: boolean };
    success?: boolean;
  };
}

@Injectable()
export class KeycloakIdentityProviderClient implements IdentityProviderClient {
  constructor(private readonly config: ConfigService) {}

  async authenticateUser(input: {
    password: string;
    phoneNumber: string;
  }): Promise<IdentityTokenSet | null> {
    return this.requestUserToken({
      client_id: this.required('KEYCLOAK_CLIENT_ID'),
      client_secret: this.required('KEYCLOAK_CLIENT_SECRET'),
      grant_type: 'password',
      password: input.password,
      username: input.phoneNumber,
    });
  }

  async refreshUserToken(
    refreshToken: string,
  ): Promise<IdentityTokenSet | null> {
    return this.requestUserToken({
      client_id: this.required('KEYCLOAK_CLIENT_ID'),
      client_secret: this.required('KEYCLOAK_CLIENT_SECRET'),
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
  }

  async resetPassword(userId: string, password: string): Promise<void> {
    const response = await fetch(
      `${this.adminBaseUrl()}/users/${encodeURIComponent(userId)}/reset-password`,
      {
        body: JSON.stringify({
          temporary: false,
          type: 'password',
          value: password,
        }),
        headers: {
          Authorization: `Bearer ${await this.adminToken()}`,
          'Content-Type': 'application/json',
        },
        method: 'PUT',
      },
    );
    if (!response.ok) {
      throw this.unavailable('Không thể đặt lại mật khẩu Keycloak');
    }
  }

  async logout(refreshToken: string): Promise<void> {
    const body = new URLSearchParams({
      client_id: this.required('KEYCLOAK_CLIENT_ID'),
      client_secret: this.required('KEYCLOAK_CLIENT_SECRET'),
      refresh_token: refreshToken,
    });
    const response = await fetch(
      `${this.baseUrl()}/realms/${encodeURIComponent(this.realm())}/protocol/openid-connect/logout`,
      {
        body,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        method: 'POST',
      },
    );
    if (!response.ok && response.status !== 400) {
      throw this.unavailable('KhÃ´ng thá»ƒ Ä‘Äƒng xuáº¥t Keycloak');
    }
  }

  async logoutAllSessions(userId: string): Promise<void> {
    const response = await fetch(
      `${this.adminBaseUrl()}/users/${encodeURIComponent(userId)}/logout`,
      {
        headers: { Authorization: `Bearer ${await this.adminToken()}` },
        method: 'POST',
      },
    );
    if (!response.ok) {
      throw this.unavailable(
        'KhÃ´ng thá»ƒ Ä‘Äƒng xuáº¥t táº¥t cáº£ phiÃªn Keycloak',
      );
    }
  }

  async createUser(input: CreateIdentityUserInput): Promise<IdentityUser> {
    const adminToken = await this.adminToken();
    const [firstName, ...remainingNames] = input.fullName.trim().split(/\s+/);
    const response = await fetch(`${this.adminBaseUrl()}/users`, {
      body: JSON.stringify({
        credentials: [
          { temporary: false, type: 'password', value: input.password },
        ],
        enabled: true,
        firstName,
        lastName: remainingNames.join(' ') || firstName,
        username: input.phoneNumber,
      }),
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      method: 'POST',
    });
    if (!response.ok && response.status !== 409)
      throw this.unavailable('Không thể tạo người dùng Keycloak');
    const user = await this.findUserByPhone(input.phoneNumber);
    if (!user)
      throw this.unavailable('Keycloak không trả về người dùng vừa tạo');
    await this.assignRoles(adminToken, user.id, input.roles);
    return user;
  }

  async disableUser(userId: string): Promise<void> {
    const response = await fetch(
      `${this.adminBaseUrl()}/users/${encodeURIComponent(userId)}`,
      {
        body: JSON.stringify({ enabled: false }),
        headers: {
          Authorization: `Bearer ${await this.adminToken()}`,
          'Content-Type': 'application/json',
        },
        method: 'PUT',
      },
    );
    if (!response.ok)
      throw this.unavailable('Không thể vô hiệu hóa người dùng Keycloak');
  }

  async findUserByPhone(phoneNumber: string): Promise<IdentityUser | null> {
    const response = await fetch(
      `${this.adminBaseUrl()}/users?exact=true&username=${encodeURIComponent(phoneNumber)}`,
      {
        headers: { Authorization: `Bearer ${await this.adminToken()}` },
      },
    );
    if (!response.ok) throw this.unavailable('Không thể truy vấn Keycloak');
    const users = (await response.json()) as KeycloakUserRepresentation[];
    const user = users[0];
    return user ? { id: user.id, phoneNumber } : null;
  }

  private async assignRoles(
    token: string,
    userId: string,
    roles: string[],
  ): Promise<void> {
    if (roles.length === 0) return;
    const roleResponse = await fetch(`${this.adminBaseUrl()}/roles`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!roleResponse.ok)
      throw this.unavailable('Không thể tải vai trò Keycloak');
    const availableRoles = (await roleResponse.json()) as {
      id: string;
      name: string;
    }[];
    const mappedRoles = availableRoles.filter((role) =>
      roles.includes(role.name),
    );
    if (mappedRoles.length !== roles.length)
      throw this.unavailable('Thiếu vai trò Keycloak đã cấu hình');
    const response = await fetch(
      `${this.adminBaseUrl()}/users/${encodeURIComponent(userId)}/role-mappings/realm`,
      {
        body: JSON.stringify(mappedRoles),
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
      },
    );
    if (!response.ok) throw this.unavailable('Không thể gán vai trò Keycloak');
  }

  private async adminToken(): Promise<string> {
    const body = new URLSearchParams({
      client_id: this.required('KEYCLOAK_ADMIN_CLIENT_ID'),
      client_secret: this.required('KEYCLOAK_ADMIN_CLIENT_SECRET'),
      grant_type: 'client_credentials',
    });
    const response = await fetch(
      `${this.baseUrl()}/realms/${encodeURIComponent(this.realm())}/protocol/openid-connect/token`,
      {
        body,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        method: 'POST',
      },
    );
    if (!response.ok)
      throw this.unavailable('Không thể xác thực service account Keycloak');
    return ((await response.json()) as KeycloakTokenResponse).access_token;
  }

  private adminBaseUrl(): string {
    return `${this.baseUrl()}/admin/realms/${encodeURIComponent(this.realm())}`;
  }

  private async requestUserToken(
    values: Record<string, string>,
  ): Promise<IdentityTokenSet | null> {
    const response = await fetch(
      `${this.baseUrl()}/realms/${encodeURIComponent(this.realm())}/protocol/openid-connect/token`,
      {
        body: new URLSearchParams(values),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        method: 'POST',
      },
    );
    if (!response.ok) return null;

    const token = (await response.json()) as KeycloakTokenResponse;
    const subject = this.tokenSubject(token.access_token);
    if (!subject || !token.refresh_token) return null;
    return {
      accessToken: token.access_token,
      expiresIn: token.expires_in ?? 0,
      refreshExpiresIn: token.refresh_expires_in ?? 0,
      refreshToken: token.refresh_token,
      subject,
      tokenType: token.token_type ?? 'Bearer',
    };
  }

  private baseUrl(): string {
    return this.required('KEYCLOAK_BASE_URL').replace(/\/$/, '');
  }
  private realm(): string {
    return this.required('KEYCLOAK_REALM');
  }
  private async requestMultipart<T>(
    path: string,
    field: string,
    file: { body: Uint8Array; contentType: string },
  ): Promise<T> {
    return this.request<T>(path, () => {
      const form = new FormData();
      form.append(
        field,
        new Blob([Buffer.from(file.body)], { type: file.contentType }),
        `${field}.jpg`,
      );
      return form;
    });
  }

  private async requestLiveness(
    front: { body: Uint8Array; contentType: string },
    selfie: { body: Uint8Array; contentType: string },
  ): Promise<PythonLivenessPayload> {
    return this.request<PythonLivenessPayload>('/ekyc/liveness', () => {
      const form = new FormData();
      form.append(
        'frontID',
        new Blob([Buffer.from(front.body)], { type: front.contentType }),
        'front.jpg',
      );
      form.append(
        'portraitImages',
        new Blob([Buffer.from(selfie.body)], { type: selfie.contentType }),
        'selfie.jpg',
      );
      return form;
    });
  }

  private async request<T>(path: string, body: () => FormData): Promise<T> {
    const timeout = Number(process.env.EKYC_REQUEST_TIMEOUT_MS ?? 90_000);
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetch(
          `${this.required('EKYC_BASE_URL').replace(/\/$/, '')}${path}`,
          {
            body: body(),
            headers: {
              'X-EKYC-API-Key': this.required('EKYC_INTERNAL_API_KEY'),
            },
            method: 'POST',
            signal: controller.signal,
          },
        );
        if (response.ok) return (await response.json()) as T;
        if (response.status < 500) this.rejected();
      } catch {
        if (attempt === 2) throw this.ekycUnavailableUnused();
      } finally {
        clearTimeout(timer);
      }
    }
    throw this.ekycUnavailableUnused();
  }

  private requireOcrData(payload: PythonOcrPayload): Record<string, unknown> {
    if (!payload.result?.success || !payload.result.data) this.rejected();
    return payload.result.data;
  }

  private requireText(data: Record<string, unknown>, key: string): string {
    const value = data[key];
    if (typeof value !== 'string' || !value.trim()) this.rejected();
    return value.trim();
  }

  private parseDate(value: string): Date {
    const normalized = /^\d{2}\/\d{2}\/\d{4}$/.test(value)
      ? `${value.slice(6, 10)}-${value.slice(3, 5)}-${value.slice(0, 2)}`
      : value;
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) this.rejected();
    return date;
  }

  private rejected(): never {
    throw new AppException(ErrorCode.EKYC_PROVIDER_REJECTED);
  }

  private ekycUnavailableUnused(): AppException {
    return new AppException(ErrorCode.EKYC_PROVIDER_UNAVAILABLE);
  }

  private required(key: string): string {
    const value = process.env[key];
    if (!value) throw this.unavailable(`Thiếu cấu hình ${key}`);
    return value;
  }
  private tokenSubject(token: string): string | null {
    const encodedPayload = token.split('.')[1];
    if (!encodedPayload) return null;
    try {
      const payload = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8'),
      ) as { sub?: unknown };
      return typeof payload.sub === 'string' ? payload.sub : null;
    } catch {
      return null;
    }
  }
  private unavailable(
    message = 'External service is unavailable',
  ): AppException {
    return new AppException(ErrorCode.KEYCLOAK_UNAVAILABLE, { message });
  }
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
      const errorText = await response.text().catch(() => '');
      let errorBody: any = null;
      try {
        errorBody = errorText ? JSON.parse(errorText) : null;
      } catch {
        // Keep the mobile-facing error generic when Fineract returns HTML or
        // another non-JSON response.
      }
      const rawErrors = Array.isArray(errorBody?.errors)
        ? errorBody.errors
        : [errorBody].filter(Boolean);
      const diagnostics = rawErrors
        .map((item: any) => ({
          developerMessage:
            typeof item?.developerMessage === 'string'
              ? item.developerMessage.slice(0, 500)
              : undefined,
          parameterName:
            typeof item?.parameterName === 'string'
              ? item.parameterName.slice(0, 200)
              : undefined,
          defaultUserMessage:
            typeof item?.defaultUserMessage === 'string'
              ? item.defaultUserMessage.slice(0, 500)
              : undefined,
        }))
        .filter(
          (item: any) =>
            item.developerMessage ||
            item.parameterName ||
            item.defaultUserMessage,
        );
      this.logger.error(
        `[Fineract schedule validation] ${JSON.stringify({ diagnostics })}`,
      );
      throw new AppException(ErrorCode.FINERACT_SCHEDULE_VALIDATION_FAILED);
    }
    if (!response.ok) {
      const errorText = await response.text();
      throw this.unavailable(`Cannot calculate loan schedule. ${errorText}`);
    }
    return (await response.json()) as FineractLoanSchedule;
  }

  async activateClient(clientId: string, activationDate?: string): Promise<FineractClient> {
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
          const body = JSON.parse(errorText) as { errors?: { userMessageGlobalisationCode?: string }[] };
          if (body.errors?.some((error) => error.userMessageGlobalisationCode === 'error.msg.savingsaccount.transaction.insufficient.account.balance')) {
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
      const data = (await response.json().catch(() => ({}))) as FineractListResponse<Record<string, any>>;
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
        const toId = this.nestedAccountId(item.toAccount, item.toSavingsAccount);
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

  private async legacyFindSavingsTransfer(
    input: Pick<
      FineractSavingsTransferInput,
      | 'fromSavingsAccountId'
      | 'toSavingsAccountId'
      | 'amount'
      | 'externalReference'
    >,
  ): Promise<FineractSavingsTransferResult | null> {
    const response = await fetch(
      `${this.baseUrl()}/accounttransfers?limit=2000&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok) {
      throw this.unavailable('Không thể truy vấn Fineract account transfer');
    }
    const data = (await response.json().catch(() => ({}))) as {
      pageItems?: Array<Record<string, any>>;
    };
    const transfer = (data.pageItems ?? []).find((item) => {
      const description = String(
        item.transferDescription ?? item.description ?? '',
      );
      const amount = Number(item.transferAmount ?? item.amount ?? 0);
      const fromId = this.nestedAccountId(
        item.fromAccount,
        item.fromSavingsAccount,
      );
      const toId = this.nestedAccountId(item.toAccount, item.toSavingsAccount);
      return (
        description === input.externalReference &&
        amount === input.amount &&
        (!fromId || fromId === input.fromSavingsAccountId) &&
        (!toId || toId === input.toSavingsAccountId)
      );
    });
    if (!transfer) return null;
    const reference = this.firstString(
      transfer.id,
      transfer.resourceId,
      transfer.entityId,
    );
    return reference
      ? { providerReference: reference, transactionId: reference }
      : null;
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

  async listClients(): Promise<FineractClient[]> {
    const response = await fetch(
      `${this.baseUrl()}/clients?limit=2000&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok)
      throw this.unavailable('Không thể truy vấn Fineract clients');
    const data =
      (await response.json()) as FineractListResponse<FineractClientSummary>;
    return (data.pageItems ?? []).map((client) => ({
      accountNo: client.accountNo,
      activatedAt: client.activationDate
        ? new Date(client.activationDate)
        : null,
      externalId: client.externalId,
      id: String(client.id),
      officeId: client.officeId ?? null,
      phoneNumber: client.mobileNo,
      status: client.status?.value ?? (client.active ? 'ACTIVE' : 'PENDING'),
    }));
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
    return products.filter((product) => product.status === 'loanProduct.active');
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
    const { correlationKey: _correlationKey, proposedSchedule: _proposedSchedule, ...payload } = input;
    const response = await fetch(`${this.baseUrl()}/rescheduleloans?tenantIdentifier=${encodeURIComponent(this.tenant())}`, {
      method: 'POST', headers: await this.headers(), body: JSON.stringify({ ...payload, locale: 'en', dateFormat: 'yyyy-MM-dd' }),
    });
    if (!response.ok) throw this.unavailable(`Cannot create Fineract reschedule request. ${await response.text()}`);
    const result = await response.json() as { resourceId: number | string };
    return { resourceId: String(result.resourceId) };
  }

  private async loanRescheduleCommand(requestId: string, command?: string, body?: Record<string, unknown>) {
    const commandQuery = command ? `&command=${encodeURIComponent(command)}` : '';
    const response = await fetch(
      `${this.baseUrl()}/rescheduleloans/${encodeURIComponent(requestId)}?tenantIdentifier=${encodeURIComponent(this.tenant())}${commandQuery}`,
      { method: body ? 'POST' : 'GET', headers: await this.headers(), ...(body ? { body: JSON.stringify(body) } : {}) },
    );
    if (!response.ok) throw this.unavailable(`Fineract reschedule command failed. ${await response.text()}`);
    return response.json();
  }

  getLoanReschedule(requestId: string) { return this.loanRescheduleCommand(requestId); }
  previewLoanReschedule(requestId: string) { return this.loanRescheduleCommand(requestId, 'previewLoanReschedule'); }
  approveLoanReschedule(requestId: string, approvedOnDate: string) {
    return this.loanRescheduleCommand(requestId, 'approve', { approvedOnDate, locale: 'en', dateFormat: 'yyyy-MM-dd' });
  }
  rejectLoanReschedule(requestId: string, rejectedOnDate: string) {
    return this.loanRescheduleCommand(requestId, 'reject', { rejectedOnDate, locale: 'en', dateFormat: 'yyyy-MM-dd' });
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
      throw this.unavailable(`Cannot calculate Fineract foreclosure quote. ${errorText}`);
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
      if (!response.ok) throw this.unavailable('Cannot query Fineract loan transactions');
      const data = await response.json() as FineractLoanTransaction[] | {
        pageItems?: FineractLoanTransaction[];
        transactions?: FineractLoanTransaction[];
        content?: FineractLoanTransaction[];
        number?: number;
        totalPages?: number;
        last?: boolean;
      };
      if (Array.isArray(data)) return data;
      items.push(...(data.content ?? data.pageItems ?? data.transactions ?? []));
      if (!data.content || data.last === true || !Number.isSafeInteger(data.totalPages) ||
        page + 1 >= data.totalPages!) return items;
      // Fail closed if the provider ignores pagination rather than duplicating evidence.
      if (data.number !== page) throw this.unavailable('Fineract transaction pagination mismatch');
      page += 1;
    } while (true);
  }

  async listLoanCharges(loanId: string): Promise<FineractLoanCharge[]> {
    const response = await fetch(
      `${this.baseUrl()}/loans/${encodeURIComponent(loanId)}/charges?tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: await this.headers() },
    );
    if (!response.ok) throw this.unavailable('Cannot query Fineract loan charges');
    const data = await response.json() as any;
    const items = Array.isArray(data) ? data : data.pageItems ?? [];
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
    const beforePenalty = Number(beforeLoan?.summary?.penaltyChargesOutstanding ?? 0);
    const canonicalDueDate = parseFineractDateText(input.dueDate);
    // Fineract treats a charge due exactly on an installment boundary as
    // belonging to the following period. Keep the domain dueDate canonical,
    // but submit the provider boundary date one day earlier and verify the
    // resulting repayment period below.
    const providerDueDate = input.expectedInstallmentNumber && canonicalDueDate
      ? formatFineractDateText(new Date(canonicalDueDate.getTime() - 86_400_000))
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
        const afterDuplicate: any = await this.getLoan(loanId).catch(() => null);
        const afterPenalty = Number(afterDuplicate?.summary?.penaltyChargesOutstanding ?? 0);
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
    const result = await response.json() as any;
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
        const afterPenalty = Number(afterLoan?.summary?.penaltyChargesOutstanding ?? 0);
        const requestedAmount = Math.round(Number(input.amount));
        if (
          Number.isFinite(afterPenalty) &&
          afterPenalty >= beforePenalty + requestedAmount
        ) {
          return {
            id: String(result.resourceId ?? result.id ?? `provider-external:${input.externalId}`),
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
    const normalizedOutstanding = Number.isFinite(Number(result.amountOutstanding))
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
      const errText = await response.text().catch(() => '');
      this.logger.error(
        `[Fineract OAuth] Cannot get token from Keycloak: ${response.status} ${errText}`,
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

@Injectable()
export class RemoteEkycProviderClient implements EkycProviderClient {
  private readonly logger = createLogger(RemoteEkycProviderClient);

  constructor(
    private readonly config: ConfigService,
    private readonly storage: ObjectStorageService,
  ) {}

  async extractFrontDocumentData(input: {
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<Partial<ExtractedEkycData>> {
    this.logger.log('[RemoteEkycProvider] Reading front document from private storage');
    const front = await this.storage.readPrivateObject(
      input.frontDocumentReference,
    );

    this.logger.log(
      `[RemoteEkycProvider] Sending Front CCCD image to python eKYC service (/ekyc/frontID)...`,
    );
    const frontResponse = await this.requestMultipart<PythonOcrPayload>(
      '/ekyc/frontID',
      'frontID',
      front,
    );
    this.logger.log('[RemoteEkycProvider] Front OCR response received');
    const frontData = this.extractOcrData(frontResponse);

    const extracted: Partial<ExtractedEkycData> = {
      citizenId: this.optionalText(frontData, ['id_number', 'idNumber']),
      dateOfBirth: this.parseOptionalDate(
        this.optionalText(frontData, ['date_of_birth', 'dob']),
      ),
      fullName: this.optionalText(frontData, ['full_name', 'fullName']),
      gender: this.optionalText(frontData, ['gender']),
      nationality: this.optionalText(frontData, ['nationality']),
      permanentAddress: this.optionalText(frontData, [
        'place_of_residence',
        'address',
      ]),
    };
    this.logger.log('[RemoteEkycProvider] Front OCR extraction completed');
    return extracted;
  }

  async extractBackDocumentData(input: {
    backDocumentReference: string;
    providerSessionId: string;
  }): Promise<Partial<ExtractedEkycData>> {
    this.logger.log('[RemoteEkycProvider] Reading back document from private storage');
    const back = await this.storage.readPrivateObject(
      input.backDocumentReference,
    );

    this.logger.log(
      `[RemoteEkycProvider] Sending Back CCCD image to python eKYC service (/ekyc/backID)...`,
    );
    const backResponse = await this.requestMultipart<PythonOcrPayload>(
      '/ekyc/backID',
      'backID',
      back,
    );
    this.logger.log('[RemoteEkycProvider] Back OCR response received');
    const backData = this.extractOcrData(backResponse);

    const extracted: Partial<ExtractedEkycData> = {
      issueDate: this.parseOptionalDate(
        this.optionalText(backData, ['issue_date', 'init_date']),
      ),
      issuePlace:
        this.optionalText(backData, [
          'issuing_authority',
          'issuer',
          'place_of_birth',
          'place',
        ]) || 'Cục Cảnh sát QLHC về TTXH',
    };
    this.logger.log('[RemoteEkycProvider] Back OCR extraction completed');
    return extracted;
  }

  async extractDocumentData(input: {
    backDocumentReference: string;
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<ExtractedEkycData> {
    this.logger.log('[RemoteEkycProvider] Reading documents from private storage');
    const [front, back] = await Promise.all([
      this.storage.readPrivateObject(input.frontDocumentReference),
      this.storage.readPrivateObject(input.backDocumentReference),
    ]);
    this.logger.log(
      `[RemoteEkycProvider] Sending Front CCCD image to python eKYC service (/ekyc/frontID)...`,
    );
    const [frontResponse, backResponse] = await Promise.all([
      this.requestMultipart<PythonOcrPayload>(
        '/ekyc/frontID',
        'frontID',
        front,
      ),
      this.requestMultipart<PythonOcrPayload>('/ekyc/backID', 'backID', back),
    ]);
    this.logger.log('[RemoteEkycProvider] OCR responses received');
    const frontData = this.extractOcrData(frontResponse);
    const backData = this.extractOcrData(backResponse);
    const extracted = {
      // Current Python eKYC returns a flat camelCase object for frontID and
      // { success, data } for backID.  Keep accepting the standard snake_case
      // shape too, so the adapter remains forward-compatible with a later
      // normalized Python response.
      citizenId: this.optionalText(frontData, ['id_number', 'idNumber']),
      dateOfBirth: this.parseOptionalDate(
        this.optionalText(frontData, ['date_of_birth', 'dob']),
      ),
      fullName: this.optionalText(frontData, ['full_name', 'fullName']),
      gender: this.optionalText(frontData, ['gender']),
      issueDate: this.parseOptionalDate(
        this.optionalText(backData, ['issue_date', 'init_date']),
      ),
      issuePlace:
        this.optionalText(backData, [
          'issuing_authority',
          'issuer',
          'place_of_birth',
          'place',
        ]) || 'Cục Cảnh sát QLHC về TTXH',
      nationality: this.optionalText(frontData, ['nationality']),
      permanentAddress: this.optionalText(frontData, [
        'place_of_residence',
        'address',
      ]),
    };
    this.logger.log('[RemoteEkycProvider] OCR extraction completed');
    return extracted;
  }

  async submitLiveness(input: {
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
  }> {
    const refs = input.selfieReferences?.length
      ? input.selfieReferences
      : [input.selfieReference];

    const [front, ...selfies] = await Promise.all([
      this.storage.readPrivateObject(input.frontDocumentReference),
      ...refs.map((ref) => this.storage.readPrivateObject(ref)),
    ]);
    const result = await this.requestLiveness(front, selfies);
    const matching = result.results?.face_matching;
    const liveness = result.results?.liveness;
    if (matching === undefined || liveness === undefined) {
      this.logger.error(
        `[RemoteEkycProvider] Invalid liveness response: hasResults=${Boolean(result.results)} ` +
          `hasFaceMatching=${matching !== undefined} hasLiveness=${liveness !== undefined}`,
      );
      this.rejected();
    }
    const matchingPassed =
      typeof matching === 'boolean' ? matching : matching.matched === true;
    const livenessPassed =
      typeof liveness === 'boolean' ? liveness : liveness.is_live === true;
    const total = typeof matching === 'boolean' ? 1 : (matching.total ?? 0);
    const matchCount =
      typeof matching === 'boolean'
        ? matching
          ? 1
          : 0
        : (matching.match_count ?? 0);
    const failureReason = !livenessPassed
      ? (result.results?.error ??
        'Không xác thực được tính sống động của khuôn mặt.')
      : !matchingPassed
        ? (result.results?.error ?? 'Khuôn mặt chưa khớp với ảnh trên CCCD.')
        : undefined;
    this.logger.log(
      `[RemoteEkycProvider] Liveness result livenessPassed=${livenessPassed} ` +
        `faceMatched=${matchingPassed} portraitCount=${selfies.length}`,
    );
    return {
      faceMatchScore:
        total > 0 ? (matchCount / total) * 100 : matchingPassed ? 100 : 0,
      faceMatched: matchingPassed,
      failureReason,
      livenessPassed,
      passed: matchingPassed && livenessPassed,
    };
  }

  private async legacyRequest<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(
      `${this.required('EKYC_BASE_URL').replace(/\/$/, '')}${path}`,
      {
        body: JSON.stringify(body),
        headers: {
          'X-EKYC-API-Key': this.required('EKYC_INTERNAL_API_KEY'),
          'Content-Type': 'application/json',
        },
        method: 'POST',
      },
    );
    if (!response.ok)
      throw new AppException(ErrorCode.EKYC_PROVIDER_UNAVAILABLE);
    return response.json() as Promise<T>;
  }

  private async requestMultipart<T>(
    path: string,
    field: string,
    file: { body: Uint8Array; contentType: string },
  ): Promise<T> {
    return this.request<T>(path, () => {
      const form = new FormData();
      form.append(
        field,
        new Blob([Buffer.from(file.body)], { type: file.contentType }),
        `${field}.jpg`,
      );
      return form;
    });
  }

  private async requestLiveness(
    front: { body: Uint8Array; contentType: string },
    selfies: Array<{ body: Uint8Array; contentType: string }>,
  ): Promise<PythonLivenessPayload> {
    return this.request<PythonLivenessPayload>('/ekyc/liveness', () => {
      const form = new FormData();
      form.append(
        'frontID',
        new Blob([Buffer.from(front.body)], { type: front.contentType }),
        'front.jpg',
      );
      selfies.forEach((s, idx) => {
        form.append(
          'portraitImages',
          new Blob([Buffer.from(s.body)], { type: s.contentType }),
          `selfie_${idx + 1}.jpg`,
        );
      });
      return form;
    });
  }

  private async request<T>(path: string, body: () => FormData): Promise<T> {
    const timeout = Number(process.env.EKYC_REQUEST_TIMEOUT_MS ?? 90_000);
    const url = `${this.required('EKYC_BASE_URL').replace(/\/$/, '')}${path}`;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetch(url, {
          body: body(),
          headers: { 'X-EKYC-API-Key': this.required('EKYC_INTERNAL_API_KEY') },
          method: 'POST',
          signal: controller.signal,
        });
        if (response.ok) return (await response.json()) as T;
        this.logger.error(
          `[RemoteEkycProvider] API request failed with HTTP ${response.status}`,
        );
        if (response.status < 500) this.rejected();
      } catch (err) {
        if (err instanceof AppException) throw err;
        this.logger.error(
          `[RemoteEkycProvider] Network/fetch error (attempt ${attempt}/2)`,
        );
        if (attempt === 2) throw this.unavailable();
      } finally {
        clearTimeout(timer);
      }
    }
    throw this.unavailable();
  }

  private extractOcrData(payload: PythonOcrPayload): Record<string, unknown> {
    const result = payload.result;
    if (!result) this.rejected();
    if (result.success === false) this.rejected();

    if (this.isRecord(result.data)) return result.data;

    // Legacy/current frontID response: { result: { idNumber, fullName, ... } }
    // A success=true response without data is malformed and must not be treated
    // as a flat document result.
    if (result.success === true) this.rejected();
    return result;
  }

  private optionalText(
    data: Record<string, unknown>,
    keys: string[],
  ): string | null {
    for (const key of keys) {
      const value = data[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  }

  private parseOptionalDate(value: string | null): Date | null {
    if (!value) return null;
    const normalized = /^\d{2}\/\d{2}\/\d{4}$/.test(value)
      ? `${value.slice(6, 10)}-${value.slice(3, 5)}-${value.slice(0, 2)}`
      : value;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  private rejected(): never {
    throw new AppException(ErrorCode.EKYC_PROVIDER_REJECTED);
  }

  private unavailable(): AppException {
    return new AppException(ErrorCode.EKYC_PROVIDER_UNAVAILABLE);
  }

  private required(key: string): string {
    const value = process.env[key];
    if (!value) {
      throw new AppException(ErrorCode.EKYC_PROVIDER_UNAVAILABLE, {
        message: `Thiếu cấu hình ${key}`,
      });
    }
    return value;
  }
}
