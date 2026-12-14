import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateIdentityUserInput,
  IdentityProviderClient,
  IdentityTokenSet,
  IdentityUser,
} from './integration.types';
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
@Injectable()
export class KeycloakIdentityProviderClient implements IdentityProviderClient {
  constructor(_config: ConfigService) {}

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
