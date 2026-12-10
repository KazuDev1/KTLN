import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decryptAes256Gcm, encryptAes256Gcm } from '@common/utils/aes-256-gcm';
import {
  computeSecretFingerprint,
  getAiUsageDateKey,
  maskSecretValue,
  sanitizeAiSecretText,
  type AiCredentialRotationStrategy,
  type AiCredentialRuntime,
  type AiCredentialRuntimeStatus,
  type AiNormalizedError,
  type AiNormalizedUsage,
  type AiProviderRuntime,
} from './ai-platform.types';
import { ProviderRegistryService } from './adapters/provider-registry.service';
import { AiCredentialEntity } from './schemas/ai-credential.schema';

@Injectable()
export class CredentialManagerService {
  private readonly logger = new Logger(CredentialManagerService.name);
  private readonly poolCooldowns = new Map<
    string,
    { status: AiCredentialRuntimeStatus; untilMs: number; message: string }
  >();
  private readonly roundRobinCursors = new Map<string, number>();

  constructor(
    @InjectModel(AiCredentialEntity.name)
    private readonly credentials: Model<AiCredentialEntity>,
    private readonly config: ConfigService,
    private readonly registry: ProviderRegistryService,
  ) {}

  getEncryptionKey(): string {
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

  encryptSecret(plaintext: string): {
    encryptedSecret: string;
    secretFingerprint: string;
    maskedSecret: string;
  } {
    const trimmed = plaintext.trim();
    return {
      encryptedSecret: encryptAes256Gcm(trimmed, this.getEncryptionKey()),
      secretFingerprint: computeSecretFingerprint(trimmed),
      maskedSecret: maskSecretValue(trimmed),
    };
  }

  decryptSecret(encryptedSecret: string): string {
    if (!encryptedSecret) return '';
    return decryptAes256Gcm(encryptedSecret, this.getEncryptionKey()).trim();
  }

  getEnvFallbackGeminiKey(): string | undefined {
    const fromConfig =
      this.config.get<string>('integrations.geminiApiKey')?.trim() ?? '';
    const fromEnv = process.env.GEMINI_API_KEY?.trim() ?? '';
    return fromConfig || fromEnv || undefined;
  }

  isPoolInCooldown(poolKey: string): boolean {
    const entry = this.poolCooldowns.get(poolKey);
    if (!entry) return false;
    if (Date.now() >= entry.untilMs) {
      this.poolCooldowns.delete(poolKey);
      return false;
    }
    return true;
  }

  isCredentialCoolingDown(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
  ): boolean {
    if (credential.cooldownUntilMs && Date.now() < credential.cooldownUntilMs) {
      return true;
    }
    const adapter = this.registry.getAdapter(provider.adapterType);
    const poolKey = adapter.resolveQuotaPoolKey(provider, credential);
    return this.isPoolInCooldown(poolKey);
  }

  async resolveRuntimeCredentialsForProvider(
    provider: AiProviderRuntime,
    strategy: AiCredentialRotationStrategy,
  ): Promise<AiCredentialRuntime[]> {
    const docs = await this.credentials
      .find({ providerId: provider.id, enabled: true })
      .sort({ priority: 1, createdAt: 1 })
      .lean()
      .exec();

    const runtimeList: AiCredentialRuntime[] = [];
    const seenKeys = new Set<string>();

    for (const doc of docs) {
      let secret = '';
      if (provider.authType !== 'none') {
        if (!doc.encryptedSecret) continue;
        try {
          secret = this.decryptSecret(doc.encryptedSecret);
        } catch {
          this.logger.warn(
            `[AI] Failed to decrypt credential "${doc.id}" for provider "${provider.code}".`,
          );
          continue;
        }
        if (!secret) continue;
        const dedupeKey = `${secret}::${doc.accountId ?? ''}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);
      }

      const cooldownMs = doc.cooldownUntil
        ? Date.parse(doc.cooldownUntil)
        : NaN;

      runtimeList.push({
        id: doc.id,
        providerId: doc.providerId,
        label: doc.label,
        secret,
        maskedSecret: doc.maskedSecret,
        accountId: doc.accountId?.trim() || undefined,
        priority: doc.priority,
        enabled: doc.enabled,
        source: 'database',
        lastStatus: doc.lastStatus ?? 'IDLE',
        requestCount: doc.requestCount ?? 0,
        successCount: doc.successCount ?? 0,
        failedCount: doc.failedCount ?? 0,
        cooldownUntilMs:
          Number.isFinite(cooldownMs) && cooldownMs > Date.now()
            ? cooldownMs
            : null,
      });
    }

    if (provider.adapterType === 'gemini') {
      const envKey = this.getEnvFallbackGeminiKey();
      if (envKey && !seenKeys.has(`${envKey}::`)) {
        runtimeList.push({
          id: 'env-gemini-fallback',
          providerId: provider.id,
          label: 'Biến môi trường (.env)',
          secret: envKey,
          maskedSecret: maskSecretValue(envKey),
          priority: 999,
          enabled: true,
          source: 'env',
          lastStatus: 'IDLE',
          requestCount: 0,
          successCount: 0,
          failedCount: 0,
          cooldownUntilMs: null,
        });
      }
    }

    if (provider.authType === 'none' && runtimeList.length === 0) {
      runtimeList.push({
        id: `${provider.id}-anonymous`,
        providerId: provider.id,
        label: 'Local Endpoint (No Auth)',
        secret: '',
        maskedSecret: 'No Auth',
        priority: 1,
        enabled: true,
        source: 'env',
        lastStatus: 'IDLE',
        requestCount: 0,
        successCount: 0,
        failedCount: 0,
        cooldownUntilMs: null,
      });
    }

    const ready = runtimeList.filter(
      (cred) => !this.isCredentialCoolingDown(provider, cred),
    );
    return this.orderByStrategy(provider.id, ready, strategy);
  }

  private orderByStrategy(
    providerId: string,
    credentials: AiCredentialRuntime[],
    strategy: AiCredentialRotationStrategy,
  ): AiCredentialRuntime[] {
    if (credentials.length <= 1) return credentials;

    if (strategy === 'round_robin') {
      const current = this.roundRobinCursors.get(providerId) ?? 0;
      const offset = current % credentials.length;
      this.roundRobinCursors.set(providerId, offset + 1);
      return [...credentials.slice(offset), ...credentials.slice(0, offset)];
    }

    if (strategy === 'healthy_first') {
      const score = (cred: AiCredentialRuntime): number => {
        if (cred.lastStatus === 'OK') return 0;
        if (cred.lastStatus === 'IDLE') return 1;
        return 2;
      };
      return [...credentials].sort((a, b) => {
        const sDiff = score(a) - score(b);
        if (sDiff !== 0) return sDiff;
        const rateA =
          a.requestCount > 0 ? a.failedCount / a.requestCount : 0;
        const rateB =
          b.requestCount > 0 ? b.failedCount / b.requestCount : 0;
        if (rateA !== rateB) return rateA - rateB;
        return a.priority - b.priority;
      });
    }

    return [...credentials].sort((a, b) => a.priority - b.priority);
  }

  async recordSuccess(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
    usage?: AiNormalizedUsage,
  ): Promise<void> {
    const adapter = this.registry.getAdapter(provider.adapterType);
    const poolKey = adapter.resolveQuotaPoolKey(provider, credential);
    this.poolCooldowns.delete(poolKey);

    if (credential.source !== 'database') return;

    const today = getAiUsageDateKey();
    const existing = await this.credentials
      .findOne({ id: credential.id })
      .lean()
      .exec();
    if (!existing) return;

    const sameDay = existing.todayDate === today;
    const totalTokens = usage?.totalTokens ?? 0;
    const promptTokens = usage?.promptTokens ?? 0;
    const completionTokens = usage?.completionTokens ?? 0;

    await this.credentials
      .updateOne(
        { id: credential.id },
        {
          $set: {
            todayDate: today,
            todayRequests: (sameDay ? existing.todayRequests : 0) + 1,
            todayTokens: (sameDay ? existing.todayTokens : 0) + totalTokens,
            requestCount: (existing.requestCount ?? 0) + 1,
            successCount: (existing.successCount ?? 0) + 1,
            totalTokens: (existing.totalTokens ?? 0) + totalTokens,
            promptTokens: (existing.promptTokens ?? 0) + promptTokens,
            completionTokens:
              (existing.completionTokens ?? 0) + completionTokens,
            lastUsedAt: new Date().toISOString(),
            lastError: null,
            lastStatus: 'OK',
            cooldownUntil: null,
          },
        },
      )
      .exec()
      .catch(() => {});
  }

  async recordFailure(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
    error: AiNormalizedError,
  ): Promise<void> {
    const safeMsg = sanitizeAiSecretText(error.message).slice(0, 260);
    const runtimeStatus: AiCredentialRuntimeStatus =
      error.category === 'RATE_LIMIT'
        ? 'QUOTA_EXCEEDED'
        : error.category === 'AUTH_ERROR'
          ? 'INVALID'
          : error.category === 'TIMEOUT'
            ? 'TIMEOUT'
            : 'ERROR';

    const cooldownDurationMs =
      error.category === 'RATE_LIMIT'
        ? provider.rateLimitConfig.cooldown429Ms
        : error.category === 'AUTH_ERROR'
          ? provider.rateLimitConfig.cooldownInvalidMs
          : provider.rateLimitConfig.cooldownErrorMs;

    const cooldownUntilMs =
      error.category === 'INVALID_REQUEST'
        ? null
        : Date.now() + Math.max(5_000, cooldownDurationMs);

    if (error.category === 'RATE_LIMIT' && cooldownUntilMs) {
      const adapter = this.registry.getAdapter(provider.adapterType);
      const poolKey = adapter.resolveQuotaPoolKey(provider, credential);
      this.poolCooldowns.set(poolKey, {
        status: runtimeStatus,
        untilMs: cooldownUntilMs,
        message: safeMsg,
      });
    }

    if (credential.source !== 'database') return;

    const today = getAiUsageDateKey();
    const existing = await this.credentials
      .findOne({ id: credential.id })
      .lean()
      .exec();
    if (!existing) return;

    const sameDay = existing.todayDate === today;

    await this.credentials
      .updateOne(
        { id: credential.id },
        {
          $set: {
            todayDate: today,
            todayRequests: (sameDay ? existing.todayRequests : 0) + 1,
            requestCount: (existing.requestCount ?? 0) + 1,
            failedCount: (existing.failedCount ?? 0) + 1,
            lastUsedAt: new Date().toISOString(),
            lastError: safeMsg,
            lastStatus: runtimeStatus,
            cooldownUntil: cooldownUntilMs
              ? new Date(cooldownUntilMs).toISOString()
              : existing.cooldownUntil,
          },
        },
      )
      .exec()
      .catch(() => {});
  }
}
