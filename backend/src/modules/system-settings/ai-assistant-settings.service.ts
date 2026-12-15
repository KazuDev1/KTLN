import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decryptAes256Gcm, encryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { getEncryptionKey } from '@common/utils/encryption-key';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { GeminiDiagnosticsService } from './gemini-diagnostics.service';
import { GeminiNormalizationService } from './gemini-normalization.service';
import { GeminiUsageService } from './gemini-usage.service';
import { SystemSetting } from './schemas/system-setting.schema';

import {
  computeGeminiKeyFingerprint,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  type ExportAiAssistantKeysResult,
  type ExportedGeminiKeyItem,
  type GeminiKeyFailureReason,
  type GeminiKeyRuntimeStatus,
  type GeminiTokenUsage,
  getUsageDateKey,
  MAX_GEMINI_API_KEYS,
  type PreviewGeminiPromptInput,
  type PreviewGeminiPromptResult,
  type PublicAiAssistantSettingsValue,
  type PublicAiUsageSummary,
  type PublicGeminiKeyItem,
  type StoredAiAssistantSettings,
  type StoredAiUsageSummary,
  type StoredGeminiKey,
  type TestGeminiKeyInput,
  type TestGeminiKeyResult,
} from './gemini-settings';
export {
  ALLOWED_GEMINI_MODELS,
  computeGeminiKeyFingerprint,
  COOLDOWN_MS_BY_REASON,
  DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  DEFAULT_GEMINI_TEMPERATURE,
  DEFAULT_GEMINI_TIMEOUT_MS,
  extractGeminiUsage,
  extractGoogleErrorMessage,
  MAX_GEMINI_API_KEYS,
  resolveGeminiCandidateUrls,
  resolveGeminiGenerateContentUrl,
  sanitizeGeminiRecommendationText,
  type ExportAiAssistantKeysResult,
  type ExportedGeminiKeyItem,
  type GeminiKeyFailureReason,
  type GeminiKeyRuntimeStatus,
  type GeminiTokenUsage,
  type PreviewGeminiPromptInput,
  type PreviewGeminiPromptResult,
  type PublicAiAssistantSettingsValue,
  type PublicAiUsageDailyItem,
  type PublicAiUsageModelItem,
  type PublicAiUsageSummary,
  type PublicGeminiKeyItem,
  type RuntimeAiAssistantConfig,
  type RuntimeGeminiKey,
  type StoredAiAssistantSettings,
  type StoredAiUsageSummary,
  type StoredDailyUsageEntry,
  type StoredGeminiKey,
  type StoredModelUsageEntry,
  type TestGeminiKeyInput,
  type TestGeminiKeyResult,
} from './gemini-settings';

@Injectable()
export class AiAssistantSettingsService {
  private readonly logger = new Logger(AiAssistantSettingsService.name);

  constructor(
    private readonly geminiUsage: GeminiUsageService,
    private readonly geminiNormalization: GeminiNormalizationService,
    private readonly geminiDiagnostics: GeminiDiagnosticsService,
    @InjectModel(SystemSetting.name)
    private readonly settings: Model<SystemSetting>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly config: ConfigService,
  ) {}

  maskApiKey(rawKey: string): string {
    return this.geminiNormalization.maskApiKey(rawKey);
  }

  private createEmptyUsageSummary(
    today = getUsageDateKey(),
  ): StoredAiUsageSummary {
    return this.geminiUsage.createEmptyUsageSummary(today);
  }

  private toPublicUsageSummary(
    summary: StoredAiUsageSummary,
  ): PublicAiUsageSummary {
    return this.geminiUsage.toPublicUsageSummary(summary);
  }

  private toPublicSettingsValue(
    stored: StoredAiAssistantSettings,
  ): PublicAiAssistantSettingsValue {
    const liveSummary =
      this.geminiUsage.usageState.aggregateUsage ??
      stored.usageSummary ??
      this.createEmptyUsageSummary();
    return {
      enabled: stored.enabled,
      model: stored.model,
      timeoutMs: stored.timeoutMs,
      systemPrompt: stored.systemPrompt,
      defaultSystemPrompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
      temperature: stored.temperature,
      maxOutputChars: stored.maxOutputChars,
      maxOutputTokens: stored.maxOutputTokens,
      envFallbackConfigured: Boolean(
        this.geminiNormalization.getEnvFallbackKey(),
      ),
      apiKeys: stored.apiKeys.map((item) => this.toPublicKeyItem(item)),
      usageSummary: this.toPublicUsageSummary(liveSummary),
    };
  }

  private toPublicKeyItem(item: StoredGeminiKey): PublicGeminiKeyItem {
    const health = this.geminiUsage.runtimeHealth.get(item.id);
    const now = Date.now();
    const activeCooldownUntil =
      health?.cooldownUntil && health.cooldownUntil > now
        ? new Date(health.cooldownUntil).toISOString()
        : null;
    const today = getUsageDateKey();
    const memUsage = this.geminiUsage.usageStats.get(item.id);
    const sameDay = (memUsage?.usageDate ?? item.usageDate) === today;

    return {
      id: item.id,
      label: item.label,
      maskedKey: item.maskedKey,
      keyFingerprint:
        this.geminiNormalization.resolveStoredKeyFingerprint(item),
      enabled: item.enabled,
      createdAt: item.createdAt,
      runtimeStatus: health?.status ?? 'IDLE',
      lastError: health?.lastError ?? null,
      lastUsedAt: health?.lastUsedAt ?? null,
      cooldownUntil: activeCooldownUntil,
      todayRequests: sameDay
        ? (memUsage?.todayRequests ?? item.todayRequests ?? 0)
        : 0,
      todayTokens: sameDay
        ? (memUsage?.todayTokens ?? item.todayTokens ?? 0)
        : 0,
      totalRequests: memUsage?.totalRequests ?? item.totalRequests ?? 0,
      totalTokens: memUsage?.totalTokens ?? item.totalTokens ?? 0,
    };
  }

  async getPublicSettings(): Promise<{
    section: 'ai-assistant';
    value: PublicAiAssistantSettingsValue;
    updatedAt: Date | null;
    updatedBy: string | null;
  }> {
    const record = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const stored = this.geminiNormalization.readStoredFromRecord(record?.value);

    return {
      section: 'ai-assistant',
      value: this.toPublicSettingsValue(stored),
      updatedAt: record?.updatedAt ?? null,
      updatedBy: record?.updatedBy ?? null,
    };
  }

  async saveSettings(value: Record<string, unknown>, staffId: string) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Cấu hình Trợ lý AI phải là một đối tượng JSON hợp lệ.',
      });
    }

    const existingRecord = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const existingStored = this.geminiNormalization.readStoredFromRecord(
      existingRecord?.value,
    );
    const existingById = new Map(
      existingStored.apiKeys.map((item) => [item.id, item]),
    );

    const enabled =
      value.enabled === undefined
        ? existingStored.enabled
        : this.geminiNormalization.parseBoolean(value.enabled, true);
    const model =
      value.model === undefined
        ? existingStored.model
        : this.geminiNormalization.normalizeModel(
            value.model,
            existingStored.model,
          );
    const timeoutMs =
      value.timeoutMs === undefined
        ? existingStored.timeoutMs
        : this.geminiNormalization.normalizeTimeout(
            value.timeoutMs,
            existingStored.timeoutMs,
          );
    const systemPrompt = this.geminiNormalization.normalizeSystemPrompt(
      value.systemPrompt,
      existingStored.systemPrompt,
    );
    const temperature = this.geminiNormalization.normalizeTemperature(
      value.temperature,
      existingStored.temperature,
    );
    const maxOutputChars = this.geminiNormalization.normalizeMaxOutputChars(
      value.maxOutputChars,
      existingStored.maxOutputChars,
    );
    const maxOutputTokens = this.geminiNormalization.normalizeMaxOutputTokens(
      value.maxOutputTokens,
      existingStored.maxOutputTokens,
    );

    if (value.apiKeys !== undefined && !Array.isArray(value.apiKeys)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Danh sách apiKeys phải là một mảng.',
      });
    }

    const rawList =
      value.apiKeys === undefined ? null : (value.apiKeys as unknown[]);
    if (rawList && rawList.length > MAX_GEMINI_API_KEYS) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `Chỉ được cấu hình tối đa ${MAX_GEMINI_API_KEYS} API key.`,
      });
    }

    let encryptionKey: string | null = null;
    const ensureEncryptionKey = () => {
      if (!encryptionKey) {
        encryptionKey = getEncryptionKey(this.config);
      }
      return encryptionKey;
    };

    const seenIds = new Set<string>();
    const seenFingerprints = new Map<string, string>();
    const normalizedKeys: StoredGeminiKey[] = rawList
      ? rawList.map((rawEntry, index) => {
          if (
            !rawEntry ||
            typeof rawEntry !== 'object' ||
            Array.isArray(rawEntry)
          ) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, {
              message: `Mục API key thứ ${index + 1} không hợp lệ.`,
            });
          }
          const entry = rawEntry as Record<string, unknown>;
          const requestedId =
            typeof entry.id === 'string' && entry.id.trim()
              ? entry.id.trim()
              : randomUUID();
          if (seenIds.has(requestedId)) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, {
              message: `Trùng định danh API key: ${requestedId}.`,
            });
          }
          seenIds.add(requestedId);

          const rawLabel =
            typeof entry.label === 'string' ? entry.label.trim() : '';
          const label = (rawLabel || `Key Gemini ${index + 1}`).slice(0, 80);
          const itemEnabled = this.geminiNormalization.parseBoolean(
            entry.enabled,
            true,
          );
          const rawPlaintextKey =
            typeof entry.apiKey === 'string' ? entry.apiKey.trim() : '';

          const previous = existingById.get(requestedId);

          if (rawPlaintextKey) {
            if (rawPlaintextKey.length < 10 || /\s/.test(rawPlaintextKey)) {
              throw new AppException(ErrorCode.VALIDATION_ERROR, {
                message: `API key "${label}" không hợp lệ (tối thiểu 10 ký tự và không chứa khoảng trắng).`,
              });
            }
            const fingerprint = computeGeminiKeyFingerprint(rawPlaintextKey);
            const duplicateOwner = seenFingerprints.get(fingerprint);
            if (duplicateOwner) {
              throw new AppException(ErrorCode.VALIDATION_ERROR, {
                message: `API key "${label}" bị trùng giá trị với "${duplicateOwner}". Mỗi API key chỉ được thêm một lần.`,
              });
            }
            seenFingerprints.set(fingerprint, label);

            const encryptedKey = encryptAes256Gcm(
              rawPlaintextKey,
              ensureEncryptionKey(),
            );
            this.geminiUsage.runtimeHealth.delete(requestedId);
            this.geminiUsage.usageStats.delete(requestedId);
            return {
              id: requestedId,
              label,
              encryptedKey,
              keyFingerprint: fingerprint,
              maskedKey: this.maskApiKey(rawPlaintextKey),
              enabled: itemEnabled,
              createdAt: previous?.createdAt ?? new Date().toISOString(),
              usageDate: getUsageDateKey(),
              todayRequests: 0,
              todayTokens: 0,
              totalRequests: 0,
              totalTokens: 0,
            };
          }

          if (!previous) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, {
              message: `API key "${label}" bị thiếu giá trị key mới hoặc không tồn tại.`,
            });
          }

          const fingerprint =
            this.geminiNormalization.resolveStoredKeyFingerprint(previous);
          if (fingerprint) {
            const duplicateOwner = seenFingerprints.get(fingerprint);
            if (duplicateOwner) {
              throw new AppException(ErrorCode.VALIDATION_ERROR, {
                message: `API key "${label}" bị trùng giá trị với "${duplicateOwner}". Mỗi API key chỉ được thêm một lần.`,
              });
            }
            seenFingerprints.set(fingerprint, label);
          }

          if (!previous.enabled && itemEnabled) {
            this.geminiUsage.runtimeHealth.delete(requestedId);
          }

          return {
            id: previous.id,
            label,
            encryptedKey: previous.encryptedKey,
            ...(fingerprint ? { keyFingerprint: fingerprint } : {}),
            maskedKey: previous.maskedKey,
            enabled: itemEnabled,
            createdAt: previous.createdAt,
            usageDate: previous.usageDate,
            todayRequests: previous.todayRequests,
            todayTokens: previous.todayTokens,
            totalRequests: previous.totalRequests,
            totalTokens: previous.totalTokens,
          };
        })
      : existingStored.apiKeys;

    const activeIds = new Set(normalizedKeys.map((item) => item.id));
    for (const trackedId of Array.from(this.geminiUsage.runtimeHealth.keys())) {
      if (trackedId !== 'env-fallback' && !activeIds.has(trackedId)) {
        this.geminiUsage.runtimeHealth.delete(trackedId);
      }
    }
    for (const trackedId of Array.from(this.geminiUsage.usageStats.keys())) {
      if (trackedId !== 'env-fallback' && !activeIds.has(trackedId)) {
        this.geminiUsage.usageStats.delete(trackedId);
      }
    }

    const payloadToStore: StoredAiAssistantSettings = {
      enabled,
      model,
      timeoutMs,
      systemPrompt,
      temperature,
      maxOutputChars,
      maxOutputTokens,
      apiKeys: normalizedKeys,
      usageSummary:
        this.geminiUsage.usageState.aggregateUsage ??
        existingStored.usageSummary ??
        this.createEmptyUsageSummary(),
    };
    this.geminiUsage.usageState.lastActiveModel = model;

    const record = await this.settings
      .findOneAndUpdate(
        { section: 'ai-assistant' },
        { $set: { value: payloadToStore, updatedBy: staffId } },
        { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
      )
      .exec();

    await this.auditLogs.create({
      action: 'SYSTEM_SETTINGS_UPDATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: 'ai-assistant',
      targetType: 'SETTINGS',
      metadata: {
        section: 'ai-assistant',
        enabled,
        model,
        timeoutMs,
        temperature,
        maxOutputChars,
        maxOutputTokens,
        promptLength: systemPrompt.length,
        keyCount: normalizedKeys.length,
        enabledKeyCount: normalizedKeys.filter((item) => item.enabled).length,
      },
    });

    const savedStored = this.geminiNormalization.readStoredFromRecord(
      record.value,
    );
    return {
      section: 'ai-assistant',
      value: this.toPublicSettingsValue(savedStored),
      updatedAt: record.updatedAt ?? null,
      updatedBy: record.updatedBy ?? null,
    };
  }

  getRuntimeConfig() {
    return this.geminiDiagnostics.getRuntimeConfig();
  }

  async exportKeysForBackup(
    staffId: string,
  ): Promise<ExportAiAssistantKeysResult> {
    const record = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const stored = this.geminiNormalization.readStoredFromRecord(record?.value);
    const keys: ExportedGeminiKeyItem[] = [];

    if (stored.apiKeys.length > 0) {
      const encryptionKey = getEncryptionKey(this.config);
      stored.apiKeys.forEach((item, index) => {
        try {
          const decrypted = decryptAes256Gcm(
            item.encryptedKey,
            encryptionKey,
          ).trim();
          if (!decrypted) return;
          keys.push({
            id: item.id,
            priority: index + 1,
            label: item.label,
            apiKey: decrypted,
            enabled: item.enabled,
            createdAt: item.createdAt,
          });
        } catch {
          this.logger.warn({
            event: 'ai.key_unavailable',
            provider: 'Gemini',
            code: 'KEY_DECRYPTION_FAILED',
          });
        }
      });
    }

    await this.auditLogs.create({
      action: 'AI_ASSISTANT_KEYS_EXPORTED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: 'ai-assistant',
      targetType: 'SETTINGS',
      metadata: {
        section: 'ai-assistant',
        keyCount: keys.length,
      },
    });

    return {
      exportedAt: new Date().toISOString(),
      model: stored.model,
      keys,
    };
  }

  isInCooldown(keyId: string) {
    return this.geminiUsage.isInCooldown(keyId);
  }

  getRuntimeStatus(keyId: string): GeminiKeyRuntimeStatus {
    return this.geminiUsage.runtimeHealth.get(keyId)?.status ?? 'IDLE';
  }
  recordSuccess(
    keyId: string,
    usage?: Partial<GeminiTokenUsage>,
    model?: string,
  ): void {
    return this.geminiUsage.recordSuccess(keyId, usage, model);
  }

  recordFailure(
    keyId: string,
    reason: GeminiKeyFailureReason,
    errorMessage?: string,
  ): void {
    return this.geminiUsage.recordFailure(keyId, reason, errorMessage);
  }

  listAvailableModels(input: {
    keyId?: string;
    apiKey?: string;
  }): Promise<{ models: string[] }> {
    return this.geminiDiagnostics.listAvailableModels(input);
  }

  testApiKey(input: TestGeminiKeyInput): Promise<TestGeminiKeyResult> {
    return this.geminiDiagnostics.testApiKey(input);
  }

  previewPrompt(
    input: PreviewGeminiPromptInput,
  ): Promise<PreviewGeminiPromptResult> {
    return this.geminiDiagnostics.previewPrompt(input);
  }
}
