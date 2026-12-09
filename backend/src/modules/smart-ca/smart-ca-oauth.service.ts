import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import type { Model } from 'mongoose';
import { encryptAes256Gcm, decryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  SmartCaHttpClient,
  SmartCaHttpError,
} from '@integrations/smart-ca-http.client';
import { mapSmartCaProviderError } from '@integrations/smart-ca-response.mapper';
import { SmartCaConnection } from './schemas/smart-ca-connection.schema';
import { SmartCaOAuthState } from './schemas/smart-ca-oauth-state.schema';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  SmartCaIdentityMismatchError,
  SmartCaIdentityVerificationService,
} from './smart-ca-identity-verification.service';

interface SmartCaTokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  expires_in: number | string;
  scope?: string;
}

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const ACCESS_TOKEN_REFRESH_SKEW_MS = 30_000;

@Injectable()
export class SmartCaOAuthService {
  private readonly refreshes = new Map<string, Promise<string>>();

  constructor(
    @InjectModel(SmartCaConnection.name)
    private readonly connections: Model<SmartCaConnection>,
    @InjectModel(SmartCaOAuthState.name)
    private readonly oauthStates: Model<SmartCaOAuthState>,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
    private readonly config: ConfigService,
    private readonly http: SmartCaHttpClient,
    private readonly identityVerification: SmartCaIdentityVerificationService,
  ) {}

  async startAuthorization(
    userId: string,
    requestOrigin?: string,
    redirectTarget?: string,
  ) {
    const state = randomBytes(32).toString('base64url');
    await this.oauthStates.create({
      expiresAt: new Date(Date.now() + OAUTH_STATE_TTL_MS),
      redirectTarget: this.sanitizeRedirectTarget(redirectTarget),
      stateHash: this.hashState(state),
      usedAt: null,
      userId,
    });

    const redirectUri = this.required('integrations.smartCaOauthRedirectUri');
    const launchUrl = new URL(redirectUri);
    if (requestOrigin) {
      try {
        const callerUrl = new URL(requestOrigin);
        if (callerUrl.protocol === 'http:' || callerUrl.protocol === 'https:') {
          launchUrl.protocol = callerUrl.protocol;
          launchUrl.host = callerUrl.host;
        }
      } catch {
        // Fall back to the configured callback origin when requestOrigin is invalid.
      }
    }
    launchUrl.pathname = launchUrl.pathname.replace(/\/callback$/, '/launch');
    launchUrl.search = '';
    launchUrl.searchParams.set('state', state);
    return {
      authorizationUrl: launchUrl.toString(),
      expiresAt: new Date(Date.now() + OAUTH_STATE_TTL_MS),
      method: 'GET' as const,
    };
  }

  async authorizationForm(state: string): Promise<string> {
    const record = await this.oauthStates
      .findOne({
        expiresAt: { $gt: new Date() },
        stateHash: this.hashState(state),
        usedAt: null,
      })
      .select('+stateHash')
      .exec();
    if (!record) throw new AppException(ErrorCode.SMART_CA_OAUTH_STATE_INVALID);

    const fields: Record<string, string> = {
      client_id: this.required('integrations.smartCaClientId'),
      redirect_uri: this.required('integrations.smartCaOauthRedirectUri'),
      response_type: 'code',
      scope: 'sign offline_access',
      state,
    };
    const inputs = Object.entries(fields)
      .map(
        ([name, value]) =>
          `<input type="hidden" name="${this.escapeHtml(name)}" value="${this.escapeHtml(value)}">`,
      )
      .join('');
    const action = this.escapeHtml(
      this.required('integrations.smartCaAuthorizationUrl'),
    );
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>VNPT SmartCA</title></head><body><form id="smartca" method="post" action="${action}">${inputs}<noscript><button type="submit">Tiếp tục đến VNPT SmartCA</button></noscript></form><script>document.getElementById('smartca').submit()</script></body></html>`;
  }

  async completeAuthorization(code: string, state: string) {
    const now = new Date();
    const oauthState = await this.oauthStates
      .findOneAndUpdate(
        {
          expiresAt: { $gt: now },
          stateHash: this.hashState(state),
          usedAt: null,
        },
        { $set: { usedAt: now } },
        { returnDocument: 'after' },
      )
      .select('+stateHash')
      .exec();
    if (!oauthState) {
      throw new AppException(ErrorCode.SMART_CA_OAUTH_STATE_INVALID);
    }

    try {
      const tokens = await this.exchangeToken({
        client_id: this.required('integrations.smartCaClientId'),
        client_secret: this.required('integrations.smartCaClientSecret'),
        code,
        grant_type: 'authorization_code',
        redirect_uri: this.required('integrations.smartCaOauthRedirectUri'),
      });
      await this.identityVerification.verify(
        oauthState.userId,
        tokens.access_token,
      );
      await this.saveTokens(oauthState.userId, tokens, now);
      await this.auditLogs.create({
        action: 'SMART_CA_CONNECTED',
        actorUserId: oauthState.userId,
        correlationId: null,
        metadata: { scope: tokens.scope ?? '' },
        result: 'SUCCESS',
        targetId: oauthState.userId,
        targetType: 'SMART_CA_CONNECTION',
      });
      return {
        connected: true,
        redirectTarget: this.sanitizeRedirectTarget(
          oauthState.redirectTarget ?? null,
        ),
      };
    } catch (error) {
      await this.auditLogs.create({
        action: 'SMART_CA_CONNECTION_FAILED',
        actorUserId: oauthState.userId,
        correlationId: null,
        metadata: {
          reasonCode: this.safeReasonCode(error),
          ...(error instanceof SmartCaIdentityMismatchError
            ? { identityMismatchReason: error.reason }
            : {}),
        },
        result: 'FAILURE',
        targetId: oauthState.userId,
        targetType: 'SMART_CA_CONNECTION',
      });
      throw this.oauthError(error);
    }
  }

  async getConnectionStatus(userId: string) {
    const connection = await this.connections.findOne({ userId }).exec();
    if (!connection) return { connected: false, status: 'NOT_CONNECTED' };
    const tokenExpiredWithoutRefresh =
      connection.status === 'ACTIVE' &&
      !connection.refreshTokenExpiresAt &&
      connection.accessTokenExpiresAt.getTime() <=
        Date.now() + ACCESS_TOKEN_REFRESH_SKEW_MS;
    const status = tokenExpiredWithoutRefresh
      ? ('REAUTH_REQUIRED' as const)
      : connection.status;
    return {
      connected: status === 'ACTIVE',
      connectedAt: connection.connectedAt,
      defaultCredentialId: connection.defaultCredentialId,
      scope: connection.scope,
      status,
    };
  }

  async disconnect(userId: string) {
    await this.connections.deleteOne({ userId }).exec();
    await this.oauthStates.deleteMany({ userId, usedAt: null }).exec();
    await this.auditLogs.create({
      action: 'SMART_CA_DISCONNECTED',
      actorUserId: userId,
      correlationId: null,
      metadata: null,
      result: 'SUCCESS',
      targetId: userId,
      targetType: 'SMART_CA_CONNECTION',
    });
    return { connected: false, status: 'NOT_CONNECTED' };
  }

  async getAccessToken(userId: string): Promise<string> {
    const active = this.refreshes.get(userId);
    if (active) return active;
    const operation = this.resolveAccessToken(userId).finally(() => {
      if (this.refreshes.get(userId) === operation)
        this.refreshes.delete(userId);
    });
    this.refreshes.set(userId, operation);
    return operation;
  }

  private async resolveAccessToken(userId: string): Promise<string> {
    const connection = await this.connections
      .findOne({ status: 'ACTIVE', userId })
      .select('+accessTokenEncrypted +refreshTokenEncrypted')
      .exec();
    if (!connection) {
      throw new AppException(ErrorCode.SMART_CA_CONNECTION_REQUIRED);
    }
    const key = this.encryptionKey();
    if (
      connection.accessTokenExpiresAt.getTime() >
      Date.now() + ACCESS_TOKEN_REFRESH_SKEW_MS
    ) {
      return decryptAes256Gcm(connection.accessTokenEncrypted, key);
    }
    if (
      !connection.refreshTokenEncrypted ||
      !connection.refreshTokenExpiresAt ||
      connection.refreshTokenExpiresAt.getTime() <= Date.now()
    ) {
      await this.requireReauthentication(userId);
      throw new AppException(ErrorCode.SMART_CA_CONNECTION_REQUIRED);
    }

    try {
      const currentRefreshToken = decryptAes256Gcm(
        connection.refreshTokenEncrypted,
        key,
      );
      const tokens = await this.exchangeToken({
        client_id: this.required('integrations.smartCaClientId'),
        client_secret: this.required('integrations.smartCaClientSecret'),
        grant_type: 'refresh_token',
        refresh_token: currentRefreshToken,
        scope: 'sign offline_access',
      });
      await this.saveTokens(userId, tokens, new Date(), true);
      return tokens.access_token;
    } catch (error) {
      if (
        error instanceof SmartCaHttpError &&
        error.providerCode === 'invalid_grant'
      ) {
        await this.requireReauthentication(userId);
        throw new AppException(ErrorCode.SMART_CA_CONNECTION_REQUIRED);
      }
      throw this.oauthError(error);
    }
  }

  private async exchangeToken(values: Record<string, string>) {
    const response = await this.http.postForm<SmartCaTokenResponse>(
      this.required('integrations.smartCaTokenUrl'),
      values,
    );
    const expiresIn = Number(response.expires_in);
    if (
      !response.access_token ||
      !Number.isFinite(expiresIn) ||
      expiresIn <= 0
    ) {
      throw new SmartCaHttpError('INVALID_RESPONSE');
    }
    return { ...response, expires_in: expiresIn };
  }

  private async saveTokens(
    userId: string,
    tokens: SmartCaTokenResponse & { expires_in: number },
    now: Date,
    refreshed = false,
  ) {
    const key = this.encryptionKey();
    const values: Record<string, unknown> = {
      accessTokenEncrypted: encryptAes256Gcm(tokens.access_token, key),
      accessTokenExpiresAt: new Date(now.getTime() + tokens.expires_in * 1000),
      refreshTokenEncrypted: tokens.refresh_token
        ? encryptAes256Gcm(tokens.refresh_token, key)
        : null,
      refreshTokenExpiresAt: tokens.refresh_token
        ? new Date(now.getTime() + REFRESH_TOKEN_TTL_MS)
        : null,
      refreshedAt: refreshed ? now : null,
      scope: tokens.scope ?? '',
      status: 'ACTIVE',
      tokenType: tokens.token_type ?? 'bearer',
    };
    if (!refreshed) values.connectedAt = now;
    await this.connections
      .findOneAndUpdate(
        { userId },
        {
          $set: values,
          $setOnInsert: { providerSubject: null },
        },
        { returnDocument: 'after', upsert: true },
      )
      .exec();
  }

  private requireReauthentication(userId: string) {
    return this.connections
      .updateOne({ userId }, { $set: { status: 'REAUTH_REQUIRED' } })
      .exec()
      .then(async (result) => {
        await this.auditLogs.create({
          action: 'SMART_CA_REAUTH_REQUIRED',
          actorUserId: userId,
          correlationId: null,
          metadata: null,
          result: 'FAILURE',
          targetId: userId,
          targetType: 'SMART_CA_CONNECTION',
        });
        return result;
      });
  }

  private safeReasonCode(error: unknown): string {
    if (error instanceof SmartCaHttpError) {
      return String(error.providerCode ?? error.kind).slice(0, 64);
    }
    if (error instanceof AppException) return String(error.code).slice(0, 64);
    return 'SMART_CA_OAUTH_FAILED';
  }

  private oauthError(error: unknown): AppException {
    if (error instanceof AppException) return error;
    if (
      error instanceof SmartCaHttpError &&
      ['invalid_grant', 'invalid_client', 'invalid_scope'].includes(
        String(error.providerCode),
      )
    ) {
      return new AppException(ErrorCode.SMART_CA_OAUTH_FAILED);
    }
    return mapSmartCaProviderError(error);
  }

  private encryptionKey(): string {
    const key = this.config.get<string>('auth.smartOtpEncryptionKey');
    if (!key) throw new AppException(ErrorCode.SMART_CA_NOT_CONFIGURED);
    return key;
  }

  async findRedirectTargetForState(state?: string): Promise<string | null> {
    if (!state) return null;
    const record = await this.oauthStates
      .findOne({ stateHash: this.hashState(state) })
      .select('redirectTarget')
      .lean()
      .exec();
    return this.sanitizeRedirectTarget(record?.redirectTarget ?? null);
  }

  private sanitizeRedirectTarget(raw?: string | null): string | null {
    const trimmed = raw?.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (!['p2plending:', 'exp:', 'exps:'].includes(parsed.protocol)) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  private hashState(state: string): string {
    return createHash('sha256').update(state).digest('hex');
  }

  private required(key: string): string {
    const value = this.config.get<string>(key);
    if (!value) throw new AppException(ErrorCode.SMART_CA_NOT_CONFIGURED);
    return value;
  }

  private escapeHtml(value: string): string {
    return value.replace(
      /[&<>"']/g,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[char]!,
    );
  }
}
