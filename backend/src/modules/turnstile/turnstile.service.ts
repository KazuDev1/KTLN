import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decryptAes256Gcm, encryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { SystemSetting } from '@modules/system-settings/schemas/system-setting.schema';
import {
  DEFAULT_STORED_TURNSTILE_CONFIG,
  DEFAULT_TURNSTILE_TIMEOUT_MS,
  TURNSTILE_MAX_TOKEN_AGE_SECONDS,
  TURNSTILE_SITEVERIFY_URL,
  isCloudflareTestSecretKey,
  isCloudflareTestSiteKey,
  mapTurnstileErrorCodesToMessage,
  maskTurnstileSecret,
  type AdminTurnstileConfig,
  type PublicTurnstileConfig,
  type StoredTurnstileConfig,
  type TurnstileActionKey,
  type TurnstileFailurePolicy,
  type TurnstileLanguage,
  type TurnstileSize,
  type TurnstileTheme,
  type TurnstileVerifyResult,
  type TurnstileWidgetMode,
  type UpdateTurnstileConfigInput,
} from './turnstile.types';

interface CachedTurnstileRecord {
  stored: StoredTurnstileConfig;
  updatedAt: string | null;
  updatedBy: string | null;
  expiresAtMs: number;
}

interface CachedOutageProbe {
  outage: boolean;
  reason: string;
  expiresAtMs: number;
}

const CACHE_TTL_MS = 15_000;
const PROBE_CACHE_TTL_MS = 5_000;
const VALID_MODES = new Set<TurnstileWidgetMode>([
  'managed',
  'non-interactive',
  'invisible',
]);
const VALID_THEMES = new Set<TurnstileTheme>(['auto', 'light', 'dark']);
const VALID_SIZES = new Set<TurnstileSize>(['normal', 'compact', 'flexible']);
const VALID_LANGUAGES = new Set<TurnstileLanguage>(['auto', 'vi', 'en']);
const VALID_FAILURE_POLICIES = new Set<TurnstileFailurePolicy>([
  'fail_closed',
  'fail_open_on_outage',
]);

@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);
  private cache: CachedTurnstileRecord | null = null;
  private probeCache: CachedOutageProbe | null = null;

  constructor(
    @InjectModel(SystemSetting.name)
    private readonly systemSettings: Model<SystemSetting>,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
    private readonly config: ConfigService,
  ) {}

  private getEnvironment(): string {
    return (
      this.config.get<string>('app.environment')?.trim() ||
      process.env.NODE_ENV?.trim() ||
      'development'
    );
  }

  private isProduction(): boolean {
    return this.getEnvironment().toLowerCase() === 'production';
  }

  private getEncryptionKey(): string {
    const configured =
      this.config.get<string>('auth.smartOtpEncryptionKey')?.trim() ||
      process.env.SMART_OTP_ENCRYPTION_KEY?.trim();
    if (!configured) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Thiếu khóa mã hóa SMART_OTP_ENCRYPTION_KEY trên máy chủ.',
      });
    }
    return configured;
  }

  invalidateCache(): void {
    this.cache = null;
    this.probeCache = null;
  }

  private normalizeStoredRecord(
    raw?: Record<string, unknown> | null,
  ): StoredTurnstileConfig {
    const val = raw ?? {};
    const actionsRaw =
      val.enabledActions && typeof val.enabledActions === 'object'
        ? (val.enabledActions as Record<string, unknown>)
        : {};

    const widgetMode = VALID_MODES.has(val.widgetMode as TurnstileWidgetMode)
      ? (val.widgetMode as TurnstileWidgetMode)
      : DEFAULT_STORED_TURNSTILE_CONFIG.widgetMode;
    const theme = VALID_THEMES.has(val.theme as TurnstileTheme)
      ? (val.theme as TurnstileTheme)
      : DEFAULT_STORED_TURNSTILE_CONFIG.theme;
    const size = VALID_SIZES.has(val.size as TurnstileSize)
      ? (val.size as TurnstileSize)
      : DEFAULT_STORED_TURNSTILE_CONFIG.size;
    const language = VALID_LANGUAGES.has(val.language as TurnstileLanguage)
      ? (val.language as TurnstileLanguage)
      : DEFAULT_STORED_TURNSTILE_CONFIG.language;
    const failurePolicy = VALID_FAILURE_POLICIES.has(
      val.failurePolicy as TurnstileFailurePolicy,
    )
      ? (val.failurePolicy as TurnstileFailurePolicy)
      : DEFAULT_STORED_TURNSTILE_CONFIG.failurePolicy;

    const rawTimeout = Number(val.verificationTimeoutMs);
    const verificationTimeoutMs =
      Number.isInteger(rawTimeout) && rawTimeout >= 2_000 && rawTimeout <= 15_000
        ? rawTimeout
        : DEFAULT_TURNSTILE_TIMEOUT_MS;

    return {
      enabled: Boolean(val.enabled),
      siteKey: typeof val.siteKey === 'string' ? val.siteKey.trim() : '',
      encryptedSecretKey:
        typeof val.encryptedSecretKey === 'string'
          ? val.encryptedSecretKey
          : '',
      maskedSecretKey:
        typeof val.maskedSecretKey === 'string' ? val.maskedSecretKey : '',
      widgetMode,
      theme,
      size,
      language,
      failurePolicy,
      verificationTimeoutMs,
      enabledActions: {
        login:
          typeof actionsRaw.login === 'boolean'
            ? actionsRaw.login
            : DEFAULT_STORED_TURNSTILE_CONFIG.enabledActions.login,
        register:
          typeof actionsRaw.register === 'boolean'
            ? actionsRaw.register
            : DEFAULT_STORED_TURNSTILE_CONFIG.enabledActions.register,
        forgotPassword:
          typeof actionsRaw.forgotPassword === 'boolean'
            ? actionsRaw.forgotPassword
            : DEFAULT_STORED_TURNSTILE_CONFIG.enabledActions.forgotPassword,
        sendOtp:
          typeof actionsRaw.sendOtp === 'boolean'
            ? actionsRaw.sendOtp
            : DEFAULT_STORED_TURNSTILE_CONFIG.enabledActions.sendOtp,
      },
    };
  }

  private async loadCachedRecord(
    bypassCache = false,
  ): Promise<CachedTurnstileRecord> {
    if (!bypassCache && this.cache && Date.now() < this.cache.expiresAtMs) {
      return this.cache;
    }

    const doc = await this.systemSettings
      .findOne({ section: 'turnstile' })
      .lean()
      .exec();

    const record: CachedTurnstileRecord = {
      stored: this.normalizeStoredRecord(
        doc?.value as Record<string, unknown> | undefined,
      ),
      updatedAt: doc?.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
      updatedBy: doc?.updatedBy ?? null,
      expiresAtMs: Date.now() + CACHE_TTL_MS,
    };

    this.cache = record;
    return record;
  }

  async getConfiguration(): Promise<AdminTurnstileConfig> {
    const record = await this.loadCachedRecord(true);
    const s = record.stored;
    return {
      enabled: s.enabled,
      siteKey: s.siteKey,
      hasSecretKey: Boolean(s.encryptedSecretKey),
      maskedSecretKey: s.maskedSecretKey,
      widgetMode: s.widgetMode,
      theme: s.theme,
      size: s.size,
      language: s.language,
      failurePolicy: s.failurePolicy,
      verificationTimeoutMs: s.verificationTimeoutMs,
      enabledActions: s.enabledActions,
      isTestKeys: isCloudflareTestSiteKey(s.siteKey),
      environment: this.getEnvironment(),
      updatedAt: record.updatedAt,
      updatedBy: record.updatedBy,
    };
  }

  async getPublicConfiguration(): Promise<PublicTurnstileConfig> {
    const { stored } = await this.loadCachedRecord();
    const isEffectivelyEnabled =
      stored.enabled &&
      Boolean(stored.siteKey) &&
      Boolean(stored.encryptedSecretKey);

    return {
      enabled: isEffectivelyEnabled,
      siteKey: isEffectivelyEnabled ? stored.siteKey : '',
      widgetMode: stored.widgetMode,
      theme: stored.theme,
      size: stored.size,
      language: stored.language,
      failurePolicy: stored.failurePolicy,
      enabledActions: stored.enabledActions,
    };
  }

  async isEnabled(): Promise<boolean> {
    const { stored } = await this.loadCachedRecord();
    return stored.enabled;
  }

  async isEnabledForAction(
    actions: TurnstileActionKey | TurnstileActionKey[],
  ): Promise<boolean> {
    const { stored } = await this.loadCachedRecord();
    if (!stored.enabled) return false;
    const list = Array.isArray(actions) ? actions : [actions];
    return list.some((act) => Boolean(stored.enabledActions[act]));
  }

  validateConfiguration(params: {
    enabled: boolean;
    siteKey: string;
    plainSecretKey?: string;
    hasExistingSecret: boolean;
    widgetMode: TurnstileWidgetMode;
    theme: TurnstileTheme;
    size: TurnstileSize;
    language: TurnstileLanguage;
    failurePolicy?: TurnstileFailurePolicy;
    verificationTimeoutMs: number;
  }): void {
    if (!VALID_MODES.has(params.widgetMode)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Widget Mode không hợp lệ (managed, non-interactive, invisible).',
      });
    }
    if (!VALID_THEMES.has(params.theme)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Theme không hợp lệ (auto, light, dark).',
      });
    }
    if (!VALID_SIZES.has(params.size)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Widget Size không hợp lệ (normal, compact, flexible).',
      });
    }
    if (!VALID_LANGUAGES.has(params.language)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Language không hợp lệ (auto, vi, en).',
      });
    }
    if (
      params.failurePolicy !== undefined &&
      !VALID_FAILURE_POLICIES.has(params.failurePolicy)
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'Failure Policy không hợp lệ (fail_closed, fail_open_on_outage).',
      });
    }
    if (
      !Number.isInteger(params.verificationTimeoutMs) ||
      params.verificationTimeoutMs < 2_000 ||
      params.verificationTimeoutMs > 15_000
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Verification Timeout phải là số nguyên từ 2000 đến 15000 ms.',
      });
    }
    if (params.siteKey && (params.siteKey.length < 10 || /\s/.test(params.siteKey))) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Site Key Cloudflare Turnstile không hợp lệ.',
      });
    }
    if (
      params.plainSecretKey &&
      (params.plainSecretKey.length < 10 || /\s/.test(params.plainSecretKey))
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Secret Key Cloudflare Turnstile không hợp lệ.',
      });
    }

    if (this.isProduction()) {
      if (
        isCloudflareTestSiteKey(params.siteKey) ||
        isCloudflareTestSecretKey(params.plainSecretKey)
      ) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message:
            'Không được phép sử dụng Cloudflare Turnstile Test Keys trên môi trường Production.',
        });
      }
    }

    if (params.enabled) {
      if (!params.siteKey) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'Cần nhập Site Key trước khi bật Cloudflare Turnstile.',
        });
      }
      if (!params.plainSecretKey && !params.hasExistingSecret) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'Cần nhập Secret Key trước khi bật Cloudflare Turnstile.',
        });
      }
    }
  }

  async updateConfiguration(
    input: UpdateTurnstileConfigInput,
    staffId: string,
  ): Promise<AdminTurnstileConfig> {
    const current = (await this.loadCachedRecord(true)).stored;

    const enabled =
      input.enabled === undefined ? current.enabled : Boolean(input.enabled);
    const siteKey =
      input.siteKey === undefined ? current.siteKey : input.siteKey.trim();
    const plainSecret =
      typeof input.secretKey === 'string' && input.secretKey.trim()
        ? input.secretKey.trim()
        : undefined;
    const widgetMode = input.widgetMode ?? current.widgetMode;
    const theme = input.theme ?? current.theme;
    const size = input.size ?? current.size;
    const language = input.language ?? current.language;
    const failurePolicy = input.failurePolicy ?? current.failurePolicy;
    const verificationTimeoutMs =
      input.verificationTimeoutMs === undefined
        ? current.verificationTimeoutMs
        : Math.round(Number(input.verificationTimeoutMs));

    const enabledActions = {
      login:
        input.enabledActions?.login === undefined
          ? current.enabledActions.login
          : Boolean(input.enabledActions.login),
      register:
        input.enabledActions?.register === undefined
          ? current.enabledActions.register
          : Boolean(input.enabledActions.register),
      forgotPassword:
        input.enabledActions?.forgotPassword === undefined
          ? current.enabledActions.forgotPassword
          : Boolean(input.enabledActions.forgotPassword),
      sendOtp:
        input.enabledActions?.sendOtp === undefined
          ? current.enabledActions.sendOtp
          : Boolean(input.enabledActions.sendOtp),
    };

    this.validateConfiguration({
      enabled,
      siteKey,
      plainSecretKey: plainSecret,
      hasExistingSecret: Boolean(current.encryptedSecretKey),
      widgetMode,
      theme,
      size,
      language,
      failurePolicy,
      verificationTimeoutMs,
    });

    // If enabling with an existing saved secret on Production, verify the saved secret isn't a test secret
    if (enabled && !plainSecret && current.encryptedSecretKey && this.isProduction()) {
      try {
        const decrypted = decryptAes256Gcm(
          current.encryptedSecretKey,
          this.getEncryptionKey(),
        );
        if (isCloudflareTestSecretKey(decrypted)) {
          throw new AppException(ErrorCode.VALIDATION_ERROR, {
            message:
              'Secret Key hiện lưu là Cloudflare Test Key và không được phép bật trên Production.',
          });
        }
      } catch (err) {
        if (err instanceof AppException) throw err;
      }
    }

    const encryptedSecretKey = plainSecret
      ? encryptAes256Gcm(plainSecret, this.getEncryptionKey())
      : current.encryptedSecretKey;
    const maskedSecretKey = plainSecret
      ? maskTurnstileSecret(plainSecret)
      : current.maskedSecretKey;

    const nextStored: StoredTurnstileConfig = {
      enabled,
      siteKey,
      encryptedSecretKey,
      maskedSecretKey,
      widgetMode,
      theme,
      size,
      language,
      failurePolicy,
      verificationTimeoutMs,
      enabledActions,
    };

    const updatedDoc = await this.systemSettings
      .findOneAndUpdate(
        { section: 'turnstile' },
        { $set: { value: nextStored, updatedBy: staffId } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      )
      .exec();

    this.invalidateCache();

    // Never log Secret Key or Turnstile Token in Audit Logs
    await this.auditLogs.create({
      action: 'SECURITY_TURNSTILE_UPDATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: 'turnstile',
      targetType: 'SECURITY_SETTINGS',
      metadata: {
        enabled,
        previousEnabled: current.enabled,
        siteKeyUpdated: siteKey !== current.siteKey,
        secretKeyRotated: Boolean(plainSecret),
        widgetMode,
        theme,
        size,
        language,
        failurePolicy,
        verificationTimeoutMs,
        enabledActions,
      },
    });

    return {
      enabled: nextStored.enabled,
      siteKey: nextStored.siteKey,
      hasSecretKey: Boolean(nextStored.encryptedSecretKey),
      maskedSecretKey: nextStored.maskedSecretKey,
      widgetMode: nextStored.widgetMode,
      theme: nextStored.theme,
      size: nextStored.size,
      language: nextStored.language,
      failurePolicy: nextStored.failurePolicy,
      verificationTimeoutMs: nextStored.verificationTimeoutMs,
      enabledActions: nextStored.enabledActions,
      isTestKeys: isCloudflareTestSiteKey(nextStored.siteKey),
      environment: this.getEnvironment(),
      updatedAt: updatedDoc?.updatedAt
        ? new Date(updatedDoc.updatedAt).toISOString()
        : new Date().toISOString(),
      updatedBy: staffId,
    };
  }

  async verifyToken(params: {
    token?: string;
    expectedAction?: string;
    remoteIp?: string;
    idempotencyKey?: string;
    overrideSecretKey?: string;
    overrideTimeoutMs?: number;
    forceVerify?: boolean;
  }): Promise<TurnstileVerifyResult> {
    const { stored } = await this.loadCachedRecord();

    if (!params.forceVerify && !stored.enabled) {
      return {
        ok: true,
        bypassed: true,
        latencyMs: 0,
        message: 'Cloudflare Turnstile đang tắt.',
      };
    }

    const token = params.token?.trim() ?? '';
    if (!token) {
      return {
        ok: false,
        latencyMs: 0,
        errorCodes: ['missing-input-response'],
        message:
          'Vui lòng hoàn tất xác minh Cloudflare Turnstile trước khi tiếp tục.',
      };
    }

    let secret = params.overrideSecretKey?.trim() ?? '';
    if (!secret && stored.encryptedSecretKey) {
      try {
        secret = decryptAes256Gcm(
          stored.encryptedSecretKey,
          this.getEncryptionKey(),
        ).trim();
      } catch {
        this.logger.error('[Turnstile] Failed to decrypt stored Secret Key.');
        return {
          ok: false,
          latencyMs: 0,
          errorCodes: ['invalid-input-secret'],
          message:
            'Không thể giải mã Secret Key Turnstile trên máy chủ. Vui lòng cập nhật lại cấu hình.',
        };
      }
    }

    if (!secret) {
      return {
        ok: false,
        latencyMs: 0,
        errorCodes: ['missing-input-secret'],
        message: 'Chưa cấu hình Secret Key cho Cloudflare Turnstile.',
      };
    }

    if (this.isProduction() && isCloudflareTestSecretKey(secret)) {
      return {
        ok: false,
        latencyMs: 0,
        errorCodes: ['test-key-in-production'],
        message:
          'Cloudflare Test Keys không được phép sử dụng trên môi trường Production.',
      };
    }

    const timeoutMs = Math.min(
      15_000,
      Math.max(
        2_000,
        params.overrideTimeoutMs ?? stored.verificationTimeoutMs ?? DEFAULT_TURNSTILE_TIMEOUT_MS,
      ),
    );
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const bodyPayload: Record<string, string> = {
        secret,
        response: token,
        idempotency_key: params.idempotencyKey || randomUUID(),
      };
      if (params.remoteIp?.trim()) {
        bodyPayload.remoteip = params.remoteIp.trim();
      }

      const response = await fetch(TURNSTILE_SITEVERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      const latencyMs = Math.max(1, Date.now() - startedAt);
      if (!response.ok) {
        this.logger.warn(
          `[Turnstile] Cloudflare siteverify returned HTTP ${response.status}`,
        );
        return {
          ok: false,
          latencyMs,
          errorCodes: [`http-${response.status}`],
          message: `Cloudflare Turnstile trả về lỗi HTTP ${response.status}. Vui lòng thử lại.`,
        };
      }

      const data = (await response.json()) as {
        success?: boolean;
        hostname?: string;
        action?: string;
        challenge_ts?: string;
        'error-codes'?: string[];
      };

      const errorCodes = Array.isArray(data['error-codes'])
        ? data['error-codes']
        : [];

      if (!data.success) {
        return {
          ok: false,
          latencyMs,
          hostname: data.hostname,
          action: data.action,
          challengeTs: data.challenge_ts,
          errorCodes,
          message: mapTurnstileErrorCodesToMessage(errorCodes),
        };
      }

      // Enforce 300-second token freshness check when challenge_ts is returned
      if (data.challenge_ts) {
        const issuedMs = Date.parse(data.challenge_ts);
        if (Number.isFinite(issuedMs)) {
          const ageSeconds = (Date.now() - issuedMs) / 1000;
          if (ageSeconds > TURNSTILE_MAX_TOKEN_AGE_SECONDS) {
            return {
              ok: false,
              latencyMs,
              hostname: data.hostname,
              action: data.action,
              challengeTs: data.challenge_ts,
              errorCodes: ['timeout-or-duplicate'],
              message:
                'Token Cloudflare Turnstile đã quá 300 giây hiệu lực. Vui lòng xác minh lại.',
            };
          }
        }
      }

      if (
        params.expectedAction &&
        data.action &&
        data.action !== params.expectedAction
      ) {
        return {
          ok: false,
          latencyMs,
          hostname: data.hostname,
          action: data.action,
          challengeTs: data.challenge_ts,
          errorCodes: ['action-mismatch'],
          message:
            'Token Turnstile không khớp với hành động hiện tại. Vui lòng thử lại.',
        };
      }

      return {
        ok: true,
        latencyMs,
        hostname: data.hostname,
        action: data.action,
        challengeTs: data.challenge_ts,
        errorCodes,
        message: `Xác minh Cloudflare Turnstile thành công (${latencyMs}ms${data.hostname ? ` · ${data.hostname}` : ''}).`,
      };
    } catch (error) {
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const isTimeout = error instanceof Error && error.name === 'AbortError';
      this.logger.warn(
        `[Turnstile] siteverify ${isTimeout ? `timed out after ${timeoutMs}ms` : 'network failure'}.`,
      );
      return {
        ok: false,
        latencyMs,
        errorCodes: [isTimeout ? 'timeout' : 'network-error'],
        message: isTimeout
          ? `Hết thời gian chờ xác minh Cloudflare Turnstile (${timeoutMs}ms). Vui lòng thử lại.`
          : 'Không thể kết nối máy chủ xác minh Cloudflare Turnstile. Vui lòng thử lại.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private isOutageOrSecretErrorCodes(codes: string[] = []): boolean {
    return codes.some(
      (code) =>
        code === 'timeout' ||
        code === 'network-error' ||
        code === 'internal-error' ||
        code === 'invalid-input-secret' ||
        code === 'missing-input-secret' ||
        /^http-5\d\d$/.test(code),
    );
  }

  private async probeCloudflareAvailability(
    stored: StoredTurnstileConfig,
  ): Promise<{ outage: boolean; reason: string }> {
    if (this.probeCache && Date.now() < this.probeCache.expiresAtMs) {
      return { outage: this.probeCache.outage, reason: this.probeCache.reason };
    }

    let secret = '';
    if (stored.encryptedSecretKey) {
      try {
        secret = decryptAes256Gcm(
          stored.encryptedSecretKey,
          this.getEncryptionKey(),
        ).trim();
      } catch {
        const res = {
          outage: true,
          reason: 'invalid-input-secret',
        };
        this.probeCache = {
          ...res,
          expiresAtMs: Date.now() + PROBE_CACHE_TTL_MS,
        };
        return res;
      }
    }

    if (!secret) {
      const res = { outage: true, reason: 'missing-input-secret' };
      this.probeCache = {
        ...res,
        expiresAtMs: Date.now() + PROBE_CACHE_TTL_MS,
      };
      return res;
    }

    if (this.isProduction() && isCloudflareTestSecretKey(secret)) {
      return { outage: false, reason: 'test-key-in-production' };
    }

    // For official Cloudflare Test Secret Keys (1x...AA), send empty response so Cloudflare returns
    // `missing-input-response` when healthy rather than unconditionally returning success on a probe string.
    const probeToken = isCloudflareTestSecretKey(secret) ? '' : '____probe____';
    const timeoutMs = Math.min(4_000, stored.verificationTimeoutMs || 4_000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(TURNSTILE_SITEVERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret,
          response: probeToken,
          idempotency_key: randomUUID(),
        }),
        signal: controller.signal,
      });

      if (!response.ok && response.status >= 500) {
        const res = { outage: true, reason: `http-${response.status}` };
        this.probeCache = {
          ...res,
          expiresAtMs: Date.now() + PROBE_CACHE_TTL_MS,
        };
        return res;
      }

      if (!response.ok) {
        const res = { outage: false, reason: `http-${response.status}` };
        this.probeCache = {
          ...res,
          expiresAtMs: Date.now() + PROBE_CACHE_TTL_MS,
        };
        return res;
      }

      const data = (await response.json()) as { 'error-codes'?: string[] };
      const errorCodes = Array.isArray(data['error-codes'])
        ? data['error-codes']
        : [];
      const outage = this.isOutageOrSecretErrorCodes(errorCodes);
      const res = {
        outage,
        reason: outage ? errorCodes.join(',') || 'cloudflare-error' : 'healthy',
      };
      this.probeCache = {
        ...res,
        expiresAtMs: Date.now() + PROBE_CACHE_TTL_MS,
      };
      return res;
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'AbortError';
      const res = {
        outage: true,
        reason: isTimeout ? 'timeout' : 'network-error',
      };
      this.probeCache = {
        ...res,
        expiresAtMs: Date.now() + PROBE_CACHE_TTL_MS,
      };
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  private recordFailOpenBestEffort(
    actions: TurnstileActionKey | TurnstileActionKey[],
    reason: string,
  ): void {
    const actionLabel = Array.isArray(actions) ? actions.join(',') : actions;
    this.logger.warn(
      `[Turnstile] Allowing "${actionLabel}" via fail-open outage policy (reason=${reason}).`,
    );
    void this.auditLogs
      .create({
        action: 'SECURITY_TURNSTILE_FAIL_OPEN',
        actorUserId: 'system',
        result: 'SUCCESS',
        targetId: 'turnstile',
        targetType: 'SECURITY_SETTINGS',
        metadata: { action: actionLabel, reason },
      })
      .catch(() => undefined);
  }

  async enforceForAction(
    actions: TurnstileActionKey | TurnstileActionKey[],
    token: string | undefined,
    context?: { remoteIp?: string; expectedAction?: string },
  ): Promise<void> {
    const required = await this.isEnabledForAction(actions);
    if (!required) {
      return;
    }

    const { stored } = await this.loadCachedRecord();
    const policy = stored.failurePolicy ?? 'fail_open_on_outage';

    if (!token || !token.trim()) {
      if (policy === 'fail_open_on_outage') {
        const probe = await this.probeCloudflareAvailability(stored);
        if (probe.outage) {
          this.recordFailOpenBestEffort(actions, probe.reason);
          return;
        }
      }
      throw new AppException(ErrorCode.TURNSTILE_REQUIRED, {
        message:
          'Vui lòng hoàn tất xác minh bảo mật Cloudflare Turnstile trước khi tiếp tục.',
      });
    }

    const result = await this.verifyToken({
      token,
      remoteIp: context?.remoteIp,
      expectedAction: context?.expectedAction,
      forceVerify: true,
    });

    if (!result.ok) {
      if (
        policy === 'fail_open_on_outage' &&
        this.isOutageOrSecretErrorCodes(result.errorCodes)
      ) {
        this.recordFailOpenBestEffort(
          actions,
          result.errorCodes?.join(',') || 'cloudflare-outage',
        );
        return;
      }
      throw new AppException(ErrorCode.TURNSTILE_VERIFICATION_FAILED, {
        message: result.message,
      });
    }
  }

  async testConfiguration(input: {
    siteKey?: string;
    secretKey?: string;
    token?: string;
    timeoutMs?: number;
    remoteIp?: string;
  }): Promise<TurnstileVerifyResult> {
    const current = (await this.loadCachedRecord(true)).stored;
    const siteKey = input.siteKey?.trim() || current.siteKey;
    const secretOverride = input.secretKey?.trim() || undefined;

    if (
      this.isProduction() &&
      (isCloudflareTestSiteKey(siteKey) ||
        isCloudflareTestSecretKey(secretOverride))
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không được sử dụng Cloudflare Test Keys trên môi trường Production.',
      });
    }

    // For official Cloudflare Test Secret Keys on localhost, allow testing with Cloudflare's dummy token if preview widget wasn't ticked yet
    const effectiveToken =
      input.token?.trim() ||
      (secretOverride && isCloudflareTestSecretKey(secretOverride)
        ? 'XXXX.DUMMY.TOKEN.XXXX'
        : isCloudflareTestSiteKey(siteKey)
          ? 'XXXX.DUMMY.TOKEN.XXXX'
          : '');

    if (!effectiveToken) {
      return {
        ok: false,
        latencyMs: 0,
        errorCodes: ['missing-input-response'],
        message:
          'Vui lòng tích vào ô xem trước Cloudflare Turnstile bên dưới để lấy token trước khi bấm Kiểm tra.',
      };
    }

    return this.verifyToken({
      token: effectiveToken,
      overrideSecretKey: secretOverride,
      overrideTimeoutMs: input.timeoutMs,
      remoteIp: input.remoteIp,
      forceVerify: true,
    });
  }
}
