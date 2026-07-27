import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateFineractClientInput,
  CreateIdentityUserInput,
  EkycProviderClient,
  EkycProviderSession,
  ExtractedEkycData,
  FineractClient,
  FineractClientApi,
  IdentityProviderClient,
  IdentityUser,
} from './integration.types';

interface KeycloakTokenResponse {
  access_token: string;
}
interface KeycloakUserRepresentation {
  id: string;
  username?: string;
}
interface FineractClientResponse {
  clientId?: number;
  resourceId?: number;
  accountNo?: string;
}
interface RemoteEkycSessionResponse {
  expiresAt: string;
  referenceId: string;
  sessionId: string;
}
interface RemoteEkycOcrResponse {
  citizenId: string;
  dateOfBirth: string;
  fullName: string;
  gender: string;
  issueDate: string;
  issuePlace: string;
  nationality: string;
  permanentAddress: string;
}

@Injectable()
export class KeycloakIdentityProviderClient implements IdentityProviderClient {
  constructor(private readonly config: ConfigService) {}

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
  private baseUrl(): string {
    return this.required('KEYCLOAK_BASE_URL').replace(/\/$/, '');
  }
  private realm(): string {
    return this.required('KEYCLOAK_REALM');
  }
  private required(key: string): string {
    const value = process.env[key];
    if (!value) throw this.unavailable(`Thiếu cấu hình ${key}`);
    return value;
  }
  private unavailable(message: string): ServiceUnavailableException {
    return new ServiceUnavailableException({
      error: 'KEYCLOAK_UNAVAILABLE',
      message,
    });
  }
}

@Injectable()
export class FineractHttpClient implements FineractClientApi {
  constructor(private readonly config: ConfigService) {}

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
          ...(input.dateOfBirth
            ? { dateOfBirth: input.dateOfBirth.toISOString().slice(0, 10) }
            : {}),
        }),
        headers: this.headers(),
        method: 'POST',
      },
    );
    if (!response.ok) throw this.unavailable('Không thể tạo Fineract client');
    const created = (await response.json()) as FineractClientResponse;
    const id = created.clientId ?? created.resourceId;
    if (!id) throw this.unavailable('Fineract không trả về client ID');
    return { accountNo: created.accountNo, id: String(id) };
  }

  async findClientByExternalId(
    externalId: string,
  ): Promise<FineractClient | null> {
    const response = await fetch(
      `${this.baseUrl()}/clients?externalId=${encodeURIComponent(externalId)}&tenantIdentifier=${encodeURIComponent(this.tenant())}`,
      { headers: this.headers() },
    );
    if (!response.ok)
      throw this.unavailable('Không thể truy vấn Fineract client');
    const data = (await response.json()) as {
      pageItems?: { accountNo?: string; id: number }[];
    };
    const client = data.pageItems?.[0];
    return client
      ? { accountNo: client.accountNo, id: String(client.id) }
      : null;
  }

  private headers(): Record<string, string> {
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
  private required(key: string): string {
    const value = process.env[key];
    if (!value) throw this.unavailable(`Thiếu cấu hình ${key}`);
    return value;
  }
  private unavailable(message: string): ServiceUnavailableException {
    return new ServiceUnavailableException({
      error: 'FINERACT_UNAVAILABLE',
      message,
    });
  }
}

@Injectable()
export class RemoteEkycProviderClient implements EkycProviderClient {
  constructor(private readonly config: ConfigService) {}

  async createVerificationSession(
    userReference: string,
  ): Promise<EkycProviderSession> {
    const data = await this.request<RemoteEkycSessionResponse>('/v1/sessions', {
      userReference,
    });
    return {
      expiresAt: new Date(data.expiresAt),
      providerReferenceId: data.referenceId,
      providerSessionId: data.sessionId,
    };
  }

  async extractDocumentData(input: {
    backDocumentReference: string;
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<ExtractedEkycData> {
    const data = await this.request<RemoteEkycOcrResponse>('/v1/ocr', input);
    return {
      citizenId: data.citizenId,
      dateOfBirth: new Date(data.dateOfBirth),
      fullName: data.fullName,
      gender: data.gender,
      issueDate: new Date(data.issueDate),
      issuePlace: data.issuePlace,
      nationality: data.nationality,
      permanentAddress: data.permanentAddress,
    };
  }

  async submitLiveness(input: {
    providerSessionId: string;
    selfieReference: string;
  }): Promise<{ faceMatchScore: number; passed: boolean }> {
    return this.request('/v1/liveness', input);
  }

  async submitVerification(
    providerSessionId: string,
  ): Promise<'PENDING' | 'MANUAL_REVIEW'> {
    return this.request('/v1/submissions', { providerSessionId });
  }

  private async request<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(
      `${this.required('EKYC_BASE_URL').replace(/\/$/, '')}${path}`,
      {
        body: JSON.stringify(body),
        headers: {
          Authorization: `Bearer ${this.required('EKYC_API_KEY')}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
      },
    );
    if (!response.ok)
      throw new ServiceUnavailableException({
        error: 'EKYC_PROVIDER_UNAVAILABLE',
        message: 'Không thể kết nối nhà cung cấp eKYC',
      });
    return response.json() as Promise<T>;
  }

  private required(key: string): string {
    const value = process.env[key];
    if (!value)
      throw new ServiceUnavailableException({
        error: 'EKYC_PROVIDER_UNAVAILABLE',
        message: `Thiếu cấu hình ${key}`,
      });
    return value;
  }
}
