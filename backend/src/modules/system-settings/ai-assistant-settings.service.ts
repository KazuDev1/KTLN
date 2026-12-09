import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decryptAes256Gcm, encryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { SystemSetting } from './schemas/system-setting.schema';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const ALLOWED_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-flash-lite-latest',
] as const;
export const DEFAULT_GEMINI_TIMEOUT_MS = 12_000;
export const MAX_GEMINI_API_KEYS = 20;
export const DEFAULT_GEMINI_TEMPERATURE = 0.3;
export const DEFAULT_GEMINI_MAX_OUTPUT_CHARS = 360;
export const DEFAULT_GEMINI_MAX_OUTPUT_TOKENS = 512;
export const DEFAULT_GEMINI_SYSTEM_PROMPT = [
  'Bạn là chuyên viên phân tích rủi ro tín dụng P2P của nền tảng PERA.',
  'Hãy viết đúng 1 đến 2 câu khuyến nghị thẩm định bằng tiếng Việt tự nhiên, súc tích (tối đa 260 ký tự) cho cán bộ phê duyệt.',
  'Quy tắc bắt buộc:',
  '- Chỉ dùng đúng các số liệu cung cấp bên dưới, không tự bịa số liệu mới.',
  '- Nêu 1-2 yếu tố nổi bật nhất (tích cực hoặc rủi ro) và gợi ý hành động thẩm định cụ thể (duyệt chuẩn, rà soát thu nhập/tài liệu, hay cân nhắc từ chối).',
  '- Chỉ trả về văn bản thuần, không markdown, không dấu *, không gạch đầu dòng, không mở đầu bằng "Khuyến nghị:".',
].join('\n');

export function sanitizeGeminiRecommendationText(
  raw: string,
  maxChars = DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
): string {
  const safeLimit = Math.min(1000, Math.max(100, Math.round(maxChars)));
  const cleaned = raw
    .replace(/[`*_#>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(Khuyến nghị AI|Khuyến nghị|Đề xuất)\s*:\s*/i, '')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= safeLimit) return cleaned;
  return `${cleaned.slice(0, safeLimit - 3).trimEnd()}...`;
}

export const COOLDOWN_MS_BY_REASON = {
  QUOTA_EXCEEDED: 60_000,
  INVALID: 10 * 60_000,
  TIMEOUT: 30_000,
  ERROR: 30_000,
} as const;

export type GeminiKeyRuntimeStatus =
  | 'IDLE'
  | 'OK'
  | 'QUOTA_EXCEEDED'
  | 'INVALID'
  | 'TIMEOUT'
  | 'ERROR';

export type GeminiKeyFailureReason = Exclude<
  GeminiKeyRuntimeStatus,
  'IDLE' | 'OK'
>;

export interface StoredGeminiKey {
  id: string;
  label: string;
  encryptedKey: string;
  maskedKey: string;
  enabled: boolean;
  createdAt: string;
}

export interface StoredAiAssistantSettings {
  enabled: boolean;
  model: string;
  timeoutMs: number;
  systemPrompt: string;
  temperature: number;
  maxOutputChars: number;
  maxOutputTokens: number;
  apiKeys: StoredGeminiKey[];
}

export interface PublicGeminiKeyItem {
  id: string;
  label: string;
  maskedKey: string;
  enabled: boolean;
  createdAt: string;
  runtimeStatus: GeminiKeyRuntimeStatus;
  lastError: string | null;
  lastUsedAt: string | null;
  cooldownUntil: string | null;
}

export interface PublicAiAssistantSettingsValue {
  enabled: boolean;
  model: string;
  timeoutMs: number;
  systemPrompt: string;
  defaultSystemPrompt: string;
  temperature: number;
  maxOutputChars: number;
  maxOutputTokens: number;
  envFallbackConfigured: boolean;
  apiKeys: PublicGeminiKeyItem[];
}

export interface RuntimeGeminiKey {
  id: string;
  label: string;
  apiKey: string;
  source: 'database' | 'env';
}

export interface RuntimeAiAssistantConfig {
  enabled: boolean;
  model: string;
  timeoutMs: number;
  systemPrompt?: string;
  temperature?: number;
  maxOutputChars?: number;
  maxOutputTokens?: number;
  keys: RuntimeGeminiKey[];
}

export interface PreviewGeminiPromptInput {
  model?: string;
  timeoutMs?: number;
  systemPrompt?: string;
  temperature?: number;
  maxOutputChars?: number;
  maxOutputTokens?: number;
}

export interface PreviewGeminiPromptResult {
  ok: boolean;
  text: string | null;
  model: string;
  keyLabel?: string;
  latencyMs: number;
  message: string;
}

export interface ExportedGeminiKeyItem {
  id: string;
  priority: number;
  label: string;
  apiKey: string;
  enabled: boolean;
  createdAt: string;
}

export interface ExportAiAssistantKeysResult {
  exportedAt: string;
  model: string;
  keys: ExportedGeminiKeyItem[];
}

export interface TestGeminiKeyInput {
  keyId?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

export interface TestGeminiKeyResult {
  ok: boolean;
  status: 'OK' | GeminiKeyFailureReason;
  latencyMs: number;
  model: string;
  message: string;
  httpStatus?: number;
  availableModels?: string[];
}

interface KeyHealthEntry {
  status: GeminiKeyRuntimeStatus;
  lastError: string | null;
  lastUsedAt: string | null;
  cooldownUntil: number | null;
}

const GEMINI_MODEL_PATTERN = /^[a-zA-Z0-9._-]{3,80}$/;
const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
]);

/**
 * Returns candidate generateContent endpoints for a Gemini key:
 * 1. Google AI Studio (`generativelanguage.googleapis.com`) works for `AIza...` and Google AI Studio `AQ.` keys.
 * 2. Vertex AI Express Mode (`aiplatform.googleapis.com`) is tried only as a secondary fallback when an `AQ.` key receives 401/403 from AI Studio.
 */
export function resolveGeminiCandidateUrls(
  apiKey: string,
  model: string,
): string[] {
  const encodedModel = encodeURIComponent(model.trim() || DEFAULT_GEMINI_MODEL);
  const studioUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`;
  if (apiKey.trim().startsWith('AQ.')) {
    return [
      studioUrl,
      `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`,
    ];
  }
  return [studioUrl];
}

export function resolveGeminiGenerateContentUrl(
  apiKey: string,
  model: string,
): string {
  return resolveGeminiCandidateUrls(apiKey, model)[0];
}

function extractGoogleErrorMessage(bodyText: string): string | null {
  if (!bodyText.trim()) return null;
  let candidate = '';
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: unknown } };
    if (typeof parsed?.error?.message === 'string') {
      candidate = parsed.error.message;
    }
  } catch {
    candidate = bodyText;
  }
  const normalized = candidate
    .replace(/AQ\.[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return null;
  return normalized.length <= 160
    ? normalized
    : `${normalized.slice(0, 157)}...`;
}

@Injectable()
export class AiAssistantSettingsService {
  private readonly logger = new Logger(AiAssistantSettingsService.name);
  private readonly runtimeHealth = new Map<string, KeyHealthEntry>();

  constructor(
    @InjectModel(SystemSetting.name)
    private readonly settings: Model<SystemSetting>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly config: ConfigService,
  ) {}

  maskApiKey(rawKey: string): string {
    const trimmed = rawKey.trim();
    if (trimmed.length <= 10) {
      return '****';
    }
    return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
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

  private getEnvFallbackKey(): string | undefined {
    const fromConfig =
      this.config.get<string>('integrations.geminiApiKey')?.trim() ?? '';
    const fromEnv = process.env.GEMINI_API_KEY?.trim() ?? '';
    return fromConfig || fromEnv || undefined;
  }

  private coerceActiveModel(candidate: string): string {
    if (DEPRECATED_GEMINI_MODELS.has(candidate.toLowerCase())) {
      return DEFAULT_GEMINI_MODEL;
    }
    return candidate;
  }

  private getDefaultModel(): string {
    const configured =
      this.config.get<string>('integrations.geminiModel')?.trim() ?? '';
    return GEMINI_MODEL_PATTERN.test(configured)
      ? this.coerceActiveModel(configured)
      : DEFAULT_GEMINI_MODEL;
  }

  private getDefaultTimeoutMs(): number {
    const configured = Number(
      this.config.get<number>('integrations.geminiTimeoutMs') ??
        DEFAULT_GEMINI_TIMEOUT_MS,
    );
    if (!Number.isFinite(configured)) {
      return DEFAULT_GEMINI_TIMEOUT_MS;
    }
    return Math.min(60_000, Math.max(2_000, Math.round(configured)));
  }

  private normalizeModel(raw: unknown, fallback: string): string {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return this.coerceActiveModel(fallback);
    }
    const candidate = String(raw).trim();
    if (!GEMINI_MODEL_PATTERN.test(candidate)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'Tên model Gemini chỉ được chứa chữ cái, số, dấu chấm, gạch ngang hoặc gạch dưới.',
      });
    }
    return this.coerceActiveModel(candidate);
  }

  private normalizeTimeout(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null || raw === '') {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 2_000 || parsed > 60_000) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Thời gian chờ phản hồi phải là số nguyên từ 2000 đến 60000 ms.',
      });
    }
    return parsed;
  }

  private parseBoolean(raw: unknown, fallback: boolean): boolean {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return fallback;
  }

  private normalizeSystemPrompt(raw: unknown, fallback: string): string {
    if (raw === undefined || raw === null) {
      return fallback;
    }
    if (typeof raw !== 'string') {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'System Prompt phải là chuỗi văn bản.',
      });
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return DEFAULT_GEMINI_SYSTEM_PROMPT;
    }
    if (trimmed.length < 10 || trimmed.length > 3000) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'System Prompt phải dài từ 10 đến 3000 ký tự.',
      });
    }
    return trimmed;
  }

  private normalizeTemperature(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null || raw === '') {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Temperature phải là số trong khoảng từ 0 đến 1.',
      });
    }
    return Math.round(parsed * 100) / 100;
  }

  private normalizeMaxOutputChars(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null || raw === '') {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 100 || parsed > 1000) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Giới hạn ký tự khuyến nghị phải là số nguyên từ 100 đến 1000.',
      });
    }
    return parsed;
  }

  private normalizeMaxOutputTokens(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null || raw === '') {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 128 || parsed > 2048) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Max Output Tokens phải là số nguyên từ 128 đến 2048.',
      });
    }
    return parsed;
  }

  private readStoredFromRecord(
    recordValue?: Record<string, unknown> | null,
  ): StoredAiAssistantSettings {
    const value = recordValue ?? {};
    const defaultModel = this.getDefaultModel();
    const defaultTimeout = this.getDefaultTimeoutMs();

    const enabled = this.parseBoolean(value.enabled, true);
    const rawModel =
      typeof value.model === 'string' &&
      GEMINI_MODEL_PATTERN.test(value.model.trim())
        ? this.coerceActiveModel(value.model.trim())
        : defaultModel;
    const rawTimeout = Number(value.timeoutMs);
    const timeoutMs =
      Number.isInteger(rawTimeout) &&
      rawTimeout >= 2_000 &&
      rawTimeout <= 60_000
        ? rawTimeout
        : defaultTimeout;

    const rawPrompt =
      typeof value.systemPrompt === 'string' && value.systemPrompt.trim().length >= 10
        ? value.systemPrompt.trim().slice(0, 3000)
        : DEFAULT_GEMINI_SYSTEM_PROMPT;
    const rawTemperature = Number(value.temperature);
    const temperature =
      Number.isFinite(rawTemperature) && rawTemperature >= 0 && rawTemperature <= 1
        ? Math.round(rawTemperature * 100) / 100
        : DEFAULT_GEMINI_TEMPERATURE;
    const rawMaxChars = Number(value.maxOutputChars);
    const maxOutputChars =
      Number.isInteger(rawMaxChars) && rawMaxChars >= 100 && rawMaxChars <= 1000
        ? rawMaxChars
        : DEFAULT_GEMINI_MAX_OUTPUT_CHARS;
    const rawMaxTokens = Number(value.maxOutputTokens);
    const maxOutputTokens =
      Number.isInteger(rawMaxTokens) && rawMaxTokens >= 128 && rawMaxTokens <= 2048
        ? rawMaxTokens
        : DEFAULT_GEMINI_MAX_OUTPUT_TOKENS;

    const apiKeys: StoredGeminiKey[] = Array.isArray(value.apiKeys)
      ? value.apiKeys
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as Record<string, unknown>).id === 'string' &&
              typeof (item as Record<string, unknown>).encryptedKey ===
                'string',
          )
          .map((item, index) => ({
            id: String(item.id).trim(),
            label:
              typeof item.label === 'string' && item.label.trim()
                ? item.label.trim()
                : `Key #${index + 1}`,
            encryptedKey: String(item.encryptedKey),
            maskedKey:
              typeof item.maskedKey === 'string' && item.maskedKey.trim()
                ? item.maskedKey.trim()
                : '****',
            enabled: this.parseBoolean(item.enabled, true),
            createdAt:
              typeof item.createdAt === 'string' && item.createdAt.trim()
                ? item.createdAt
                : new Date().toISOString(),
          }))
      : [];

    return {
      enabled,
      model: rawModel,
      timeoutMs,
      systemPrompt: rawPrompt,
      temperature,
      maxOutputChars,
      maxOutputTokens,
      apiKeys,
    };
  }

  private toPublicKeyItem(item: StoredGeminiKey): PublicGeminiKeyItem {
    const health = this.runtimeHealth.get(item.id);
    const now = Date.now();
    const activeCooldownUntil =
      health?.cooldownUntil && health.cooldownUntil > now
        ? new Date(health.cooldownUntil).toISOString()
        : null;

    return {
      id: item.id,
      label: item.label,
      maskedKey: item.maskedKey,
      enabled: item.enabled,
      createdAt: item.createdAt,
      runtimeStatus: health?.status ?? 'IDLE',
      lastError: health?.lastError ?? null,
      lastUsedAt: health?.lastUsedAt ?? null,
      cooldownUntil: activeCooldownUntil,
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
    const stored = this.readStoredFromRecord(record?.value);

    return {
      section: 'ai-assistant',
      value: {
        enabled: stored.enabled,
        model: stored.model,
        timeoutMs: stored.timeoutMs,
        systemPrompt: stored.systemPrompt,
        defaultSystemPrompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
        temperature: stored.temperature,
        maxOutputChars: stored.maxOutputChars,
        maxOutputTokens: stored.maxOutputTokens,
        envFallbackConfigured: Boolean(this.getEnvFallbackKey()),
        apiKeys: stored.apiKeys.map((item) => this.toPublicKeyItem(item)),
      },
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
    const existingStored = this.readStoredFromRecord(existingRecord?.value);
    const existingById = new Map(
      existingStored.apiKeys.map((item) => [item.id, item]),
    );

    const enabled =
      value.enabled === undefined
        ? existingStored.enabled
        : this.parseBoolean(value.enabled, true);
    const model =
      value.model === undefined
        ? existingStored.model
        : this.normalizeModel(value.model, existingStored.model);
    const timeoutMs =
      value.timeoutMs === undefined
        ? existingStored.timeoutMs
        : this.normalizeTimeout(value.timeoutMs, existingStored.timeoutMs);
    const systemPrompt = this.normalizeSystemPrompt(
      value.systemPrompt,
      existingStored.systemPrompt,
    );
    const temperature = this.normalizeTemperature(
      value.temperature,
      existingStored.temperature,
    );
    const maxOutputChars = this.normalizeMaxOutputChars(
      value.maxOutputChars,
      existingStored.maxOutputChars,
    );
    const maxOutputTokens = this.normalizeMaxOutputTokens(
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
        encryptionKey = this.getEncryptionKey();
      }
      return encryptionKey;
    };

    const seenIds = new Set<string>();
    const normalizedKeys: StoredGeminiKey[] = rawList
      ? rawList.map(
      (rawEntry, index) => {
        if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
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
        const itemEnabled = this.parseBoolean(entry.enabled, true);
        const rawPlaintextKey =
          typeof entry.apiKey === 'string' ? entry.apiKey.trim() : '';

        const previous = existingById.get(requestedId);

        if (rawPlaintextKey) {
          if (rawPlaintextKey.length < 10 || /\s/.test(rawPlaintextKey)) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, {
              message: `API key "${label}" không hợp lệ (tối thiểu 10 ký tự và không chứa khoảng trắng).`,
            });
          }
          const encryptedKey = encryptAes256Gcm(
            rawPlaintextKey,
            ensureEncryptionKey(),
          );
          this.runtimeHealth.delete(requestedId);
          return {
            id: requestedId,
            label,
            encryptedKey,
            maskedKey: this.maskApiKey(rawPlaintextKey),
            enabled: itemEnabled,
            createdAt: previous?.createdAt ?? new Date().toISOString(),
          };
        }

        if (!previous) {
          throw new AppException(ErrorCode.VALIDATION_ERROR, {
            message: `API key "${label}" bị thiếu giá trị key mới hoặc không tồn tại.`,
          });
        }

        if (!previous.enabled && itemEnabled) {
          this.runtimeHealth.delete(requestedId);
        }

        return {
          id: previous.id,
          label,
          encryptedKey: previous.encryptedKey,
          maskedKey: previous.maskedKey,
          enabled: itemEnabled,
          createdAt: previous.createdAt,
        };
      },
    )
      : existingStored.apiKeys;

    const activeIds = new Set(normalizedKeys.map((item) => item.id));
    for (const trackedId of Array.from(this.runtimeHealth.keys())) {
      if (trackedId !== 'env-fallback' && !activeIds.has(trackedId)) {
        this.runtimeHealth.delete(trackedId);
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
    };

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

    const savedStored = this.readStoredFromRecord(record.value);
    return {
      section: 'ai-assistant',
      value: {
        enabled: savedStored.enabled,
        model: savedStored.model,
        timeoutMs: savedStored.timeoutMs,
        systemPrompt: savedStored.systemPrompt,
        defaultSystemPrompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
        temperature: savedStored.temperature,
        maxOutputChars: savedStored.maxOutputChars,
        maxOutputTokens: savedStored.maxOutputTokens,
        envFallbackConfigured: Boolean(this.getEnvFallbackKey()),
        apiKeys: savedStored.apiKeys.map((item) => this.toPublicKeyItem(item)),
      },
      updatedAt: record.updatedAt ?? null,
      updatedBy: record.updatedBy ?? null,
    };
  }

  async getRuntimeConfig(): Promise<RuntimeAiAssistantConfig> {
    const record = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const stored = this.readStoredFromRecord(record?.value);

    const keys: RuntimeGeminiKey[] = [];
    const seenPlainKeys = new Set<string>();

    if (stored.apiKeys.some((item) => item.enabled)) {
      let encryptionKey: string | null = null;
      try {
        encryptionKey = this.getEncryptionKey();
      } catch (error) {
        this.logger.warn(
          `[Gemini] Cannot resolve encryption key for stored API keys: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }

      if (encryptionKey) {
        for (const item of stored.apiKeys) {
          if (!item.enabled) continue;
          try {
            const decrypted = decryptAes256Gcm(
              item.encryptedKey,
              encryptionKey,
            ).trim();
            if (!decrypted || seenPlainKeys.has(decrypted)) continue;
            seenPlainKeys.add(decrypted);
            keys.push({
              id: item.id,
              label: item.label,
              apiKey: decrypted,
              source: 'database',
            });
          } catch {
            this.logger.warn(
              `[Gemini] Failed to decrypt API key "${item.id}", skipping.`,
            );
            this.recordFailure(
              item.id,
              'INVALID',
              'Không thể giải mã API key đã lưu',
            );
          }
        }
      }
    }

    const envKey = this.getEnvFallbackKey();
    if (envKey && !seenPlainKeys.has(envKey)) {
      keys.push({
        id: 'env-fallback',
        label: 'Biến môi trường (.env)',
        apiKey: envKey,
        source: 'env',
      });
    }

    return {
      enabled: stored.enabled,
      model: stored.model,
      timeoutMs: stored.timeoutMs,
      systemPrompt: stored.systemPrompt,
      temperature: stored.temperature,
      maxOutputChars: stored.maxOutputChars,
      maxOutputTokens: stored.maxOutputTokens,
      keys,
    };
  }

  async exportKeysForBackup(
    staffId: string,
  ): Promise<ExportAiAssistantKeysResult> {
    const record = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const stored = this.readStoredFromRecord(record?.value);
    const keys: ExportedGeminiKeyItem[] = [];

    if (stored.apiKeys.length > 0) {
      const encryptionKey = this.getEncryptionKey();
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
          this.logger.warn(
            `[Gemini] Failed to decrypt API key "${item.id}" during backup export, skipping.`,
          );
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

  isInCooldown(keyId: string): boolean {
    const entry = this.runtimeHealth.get(keyId);
    if (!entry?.cooldownUntil) return false;
    return Date.now() < entry.cooldownUntil;
  }

  getRuntimeStatus(keyId: string): GeminiKeyRuntimeStatus {
    return this.runtimeHealth.get(keyId)?.status ?? 'IDLE';
  }

  recordSuccess(keyId: string): void {
    this.runtimeHealth.set(keyId, {
      status: 'OK',
      lastError: null,
      lastUsedAt: new Date().toISOString(),
      cooldownUntil: null,
    });
  }

  recordFailure(
    keyId: string,
    reason: GeminiKeyFailureReason,
    errorMessage?: string,
  ): void {
    const cooldownMs = COOLDOWN_MS_BY_REASON[reason];
    this.runtimeHealth.set(keyId, {
      status: reason,
      lastError: errorMessage?.trim() || null,
      lastUsedAt: new Date().toISOString(),
      cooldownUntil: Date.now() + cooldownMs,
    });
  }

  private async resolveKeyForAction(input: {
    keyId?: string;
    apiKey?: string;
  }): Promise<{
    resolvedPlainKey: string;
    requestedKeyId?: string;
    stored: StoredAiAssistantSettings;
  }> {
    const record = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const stored = this.readStoredFromRecord(record?.value);

    const providedKey =
      typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    const requestedKeyId =
      typeof input.keyId === 'string' && input.keyId.trim()
        ? input.keyId.trim()
        : undefined;

    let resolvedPlainKey = providedKey;
    if (!resolvedPlainKey && requestedKeyId) {
      if (requestedKeyId === 'env-fallback') {
        resolvedPlainKey = this.getEnvFallbackKey() ?? '';
      } else {
        const storedItem = stored.apiKeys.find(
          (item) => item.id === requestedKeyId,
        );
        if (storedItem) {
          try {
            resolvedPlainKey = decryptAes256Gcm(
              storedItem.encryptedKey,
              this.getEncryptionKey(),
            ).trim();
          } catch {
            throw new AppException(ErrorCode.VALIDATION_ERROR, {
              message: 'Không thể giải mã API key để kiểm tra.',
            });
          }
        }
      }
    }

    if (!resolvedPlainKey) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Vui lòng nhập hoặc chọn một API key hợp lệ để kiểm tra.',
      });
    }
    if (resolvedPlainKey.length < 10 || /\s/.test(resolvedPlainKey)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'API key không hợp lệ (tối thiểu 10 ký tự và không chứa khoảng trắng).',
      });
    }

    return { resolvedPlainKey, requestedKeyId, stored };
  }

  private async fetchAvailableStudioModels(
    apiKey: string,
    timeoutMs: number,
  ): Promise<string[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(2_000, timeoutMs));
    try {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
          },
          signal: controller.signal,
        },
      );
      if (!response.ok) {
        return [];
      }
      const payload = (await response.json()) as {
        models?: Array<{
          name?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      const excludedPattern =
        /(embedding|imagen|veo|tts|audio|robotics|computer-use|image-preview|deep-research|omni|preview|exp|2\.0|1\.5)/i;
      const models = (payload.models ?? [])
        .filter(
          (item) =>
            typeof item?.name === 'string' &&
            item.name.startsWith('models/gemini-') &&
            (!Array.isArray(item.supportedGenerationMethods) ||
              item.supportedGenerationMethods.includes('generateContent')),
        )
        .map((item) => String(item.name).replace(/^models\//, ''))
        .filter((name) => !excludedPattern.test(name));

      const unique = Array.from(new Set(models));
      unique.sort((a, b) => {
        const aFlash = /flash/i.test(a) ? 0 : 1;
        const bFlash = /flash/i.test(b) ? 0 : 1;
        if (aFlash !== bFlash) return aFlash - bFlash;
        return b.localeCompare(a);
      });
      return unique.slice(0, 3);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async listAvailableModels(input: {
    keyId?: string;
    apiKey?: string;
  }): Promise<{ models: string[] }> {
    const { resolvedPlainKey, stored } = await this.resolveKeyForAction(input);
    const models = await this.fetchAvailableStudioModels(
      resolvedPlainKey,
      Math.min(stored.timeoutMs, 8_000),
    );
    return { models };
  }

  async testApiKey(input: TestGeminiKeyInput): Promise<TestGeminiKeyResult> {
    const { resolvedPlainKey, requestedKeyId, stored } =
      await this.resolveKeyForAction(input);

    const model = this.normalizeModel(input.model, stored.model);
    const timeoutMs = Math.min(
      30_000,
      this.normalizeTimeout(input.timeoutMs, Math.min(stored.timeoutMs, 10_000)),
    );

    const candidateUrls = resolveGeminiCandidateUrls(resolvedPlainKey, model);
    const startedAt = Date.now();

    for (let i = 0; i < candidateUrls.length; i += 1) {
      const url = candidateUrls[i];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': resolvedPlainKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Trả lời đúng 1 từ: OK' }] }],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 32,
            },
          }),
          signal: controller.signal,
        });

        const latencyMs = Math.max(1, Date.now() - startedAt);

        if (response.ok) {
          if (requestedKeyId) {
            this.recordSuccess(requestedKeyId);
          }
          return {
            ok: true,
            status: 'OK',
            httpStatus: response.status,
            latencyMs,
            model,
            message: `Kết nối Gemini (${model}) thành công trong ${latencyMs}ms.`,
          };
        }

        const bodyText =
          typeof response.text === 'function'
            ? await response.text().catch(() => '')
            : '';
        const googleDetail = extractGoogleErrorMessage(bodyText);

        if (response.status === 429) {
          const message = googleDetail
            ? `Key đã chạm giới hạn quota / tốc độ (HTTP 429: ${googleDetail})`
            : 'Key đã chạm giới hạn quota / tốc độ (HTTP 429).';
          if (requestedKeyId) {
            this.recordFailure(requestedKeyId, 'QUOTA_EXCEEDED', message);
          }
          return {
            ok: false,
            status: 'QUOTA_EXCEEDED',
            httpStatus: 429,
            latencyMs,
            model,
            message,
          };
        }

        if (response.status === 401 || response.status === 403) {
          if (i + 1 < candidateUrls.length) {
            continue;
          }
          const message = googleDetail
            ? `API key không hợp lệ hoặc không có quyền truy cập Gemini (HTTP ${response.status}: ${googleDetail})`
            : `API key không hợp lệ hoặc không có quyền truy cập Gemini (HTTP ${response.status}).`;
          if (requestedKeyId) {
            this.recordFailure(requestedKeyId, 'INVALID', message);
          }
          return {
            ok: false,
            status: 'INVALID',
            httpStatus: response.status,
            latencyMs,
            model,
            message,
          };
        }

        if (
          response.status === 400 &&
          /API_KEY_INVALID|API key not valid|UNAUTHENTICATED|invalid api key/i.test(
            bodyText,
          )
        ) {
          const message = googleDetail
            ? `API key không hợp lệ (HTTP 400: ${googleDetail})`
            : 'API key không hợp lệ (HTTP 400).';
          if (requestedKeyId) {
            this.recordFailure(requestedKeyId, 'INVALID', message);
          }
          return {
            ok: false,
            status: 'INVALID',
            httpStatus: 400,
            latencyMs,
            model,
            message,
          };
        }

        if (response.status === 404) {
          const availableModels = await this.fetchAvailableStudioModels(
            resolvedPlainKey,
            Math.min(timeoutMs, 6_000),
          );
          const message =
            availableModels.length > 0
              ? `Model "${model}" không khả dụng với key này (HTTP 404). Hãy chọn model key hỗ trợ: ${availableModels.slice(0, 4).join(', ')}.`
              : googleDetail
                ? `Gemini trả về mã lỗi HTTP 404: ${googleDetail}`
                : `Model "${model}" không khả dụng hoặc chưa bật Gemini API (HTTP 404).`;
          if (requestedKeyId) {
            this.recordFailure(requestedKeyId, 'ERROR', message);
          }
          return {
            ok: false,
            status: 'ERROR',
            httpStatus: 404,
            availableModels,
            latencyMs,
            model,
            message,
          };
        }

        const message = googleDetail
          ? `Gemini trả về mã lỗi HTTP ${response.status}: ${googleDetail}`
          : `Gemini trả về mã lỗi HTTP ${response.status}.`;
        if (requestedKeyId) {
          this.recordFailure(requestedKeyId, 'ERROR', message);
        }
        return {
          ok: false,
          status: 'ERROR',
          httpStatus: response.status,
          latencyMs,
          model,
          message,
        };
      } catch (error) {
        if (i + 1 < candidateUrls.length) {
          continue;
        }
        const latencyMs = Math.max(1, Date.now() - startedAt);
        const isTimeout = error instanceof Error && error.name === 'AbortError';
        const status: GeminiKeyFailureReason = isTimeout ? 'TIMEOUT' : 'ERROR';
        const message = isTimeout
          ? `Hết thời gian chờ phản hồi từ Gemini (${timeoutMs}ms).`
          : 'Không thể kết nối đến máy chủ Gemini.';
        if (requestedKeyId) {
          this.recordFailure(requestedKeyId, status, message);
        }
        return {
          ok: false,
          status,
          latencyMs,
          model,
          message,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      ok: false,
      status: 'ERROR',
      latencyMs: Math.max(1, Date.now() - startedAt),
      model,
      message: 'Không thể kết nối đến máy chủ Gemini.',
    };
  }

  async previewPrompt(
    input: PreviewGeminiPromptInput,
  ): Promise<PreviewGeminiPromptResult> {
    const runtime = await this.getRuntimeConfig();
    const model = this.normalizeModel(input.model, runtime.model);
    const timeoutMs = this.normalizeTimeout(input.timeoutMs, runtime.timeoutMs);
    const systemPrompt = this.normalizeSystemPrompt(
      input.systemPrompt,
      runtime.systemPrompt ?? DEFAULT_GEMINI_SYSTEM_PROMPT,
    );
    const temperature = this.normalizeTemperature(
      input.temperature,
      runtime.temperature ?? DEFAULT_GEMINI_TEMPERATURE,
    );
    const maxOutputChars = this.normalizeMaxOutputChars(
      input.maxOutputChars,
      runtime.maxOutputChars ?? DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
    );
    const maxOutputTokens = this.normalizeMaxOutputTokens(
      input.maxOutputTokens,
      runtime.maxOutputTokens ?? DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
    );

    const readyKeys = runtime.keys.filter((key) => !this.isInCooldown(key.id));
    if (readyKeys.length === 0) {
      return {
        ok: false,
        text: null,
        model,
        latencyMs: 0,
        message:
          runtime.keys.length === 0
            ? 'Chưa có API key nào đang bật để chạy thử mẫu.'
            : 'Tất cả API key đều đang tạm nghỉ do hết quota hoặc lỗi; vui lòng thử lại sau.',
      };
    }

    const sampleUserPrompt = [
      'Dữ liệu hồ sơ mẫu (ẩn danh):',
      '- Xác suất vỡ nợ XGBoost (PD): 14.2% | Mức rủi ro: Trung bình',
      '- Khoản vay: 30.0 triệu VND | Kỳ hạn: 12 tháng | Lãi suất: 16.5%/năm | Mục đích: Mở rộng kinh doanh',
      '- Thu nhập tháng: 18.0 triệu VND | Tỷ lệ khoản vay / thu nhập năm: 13.9%',
      '- Tuổi: 31 | Thâm niên làm việc: 4 năm | Nhà ở: Thuê nhà | Lịch sử tín dụng: 5 năm',
      '- Điểm tín dụng nội bộ: 645 (Tốt) | Nhóm nợ: 1',
      '- Số tài liệu chứng minh đã nộp: 2 tệp',
    ].join('\n');

    const startedAt = Date.now();
    let lastError = 'Không thể tạo khuyến nghị mẫu lúc này.';

    for (const key of readyKeys) {
      const urls = resolveGeminiCandidateUrls(key.apiKey, model);
      for (let i = 0; i < urls.length; i += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await fetch(urls[i], {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: sampleUserPrompt }] }],
              generationConfig: {
                temperature,
                maxOutputTokens,
              },
            }),
            signal: controller.signal,
          });

          if (response.status === 429) {
            this.recordFailure(
              key.id,
              'QUOTA_EXCEEDED',
              'HTTP 429 - Vượt giới hạn quota',
            );
            lastError = 'Key đang bật chạm giới hạn quota (HTTP 429).';
            break;
          }

          if (
            (response.status === 401 || response.status === 403) &&
            i + 1 < urls.length
          ) {
            continue;
          }

          if (!response.ok) {
            const bodyText =
              typeof response.text === 'function'
                ? await response.text().catch(() => '')
                : '';
            const detail = extractGoogleErrorMessage(bodyText);
            lastError = detail
              ? `HTTP ${response.status}: ${detail}`
              : `HTTP ${response.status}`;
            this.recordFailure(key.id, 'ERROR', lastError);
            break;
          }

          const payload = (await response.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const rawText =
            payload.candidates?.[0]?.content?.parts
              ?.map((part) => part.text ?? '')
              .join(' ') ?? '';
          const cleaned = sanitizeGeminiRecommendationText(
            rawText,
            maxOutputChars,
          );
          if (!cleaned) {
            lastError = 'Gemini trả về nội dung trống.';
            break;
          }

          this.recordSuccess(key.id);
          return {
            ok: true,
            text: cleaned,
            model,
            keyLabel: key.label,
            latencyMs: Math.max(1, Date.now() - startedAt),
            message: 'Tạo khuyến nghị mẫu thành công.',
          };
        } catch (error) {
          if (i + 1 < urls.length) continue;
          const isTimeout =
            error instanceof Error && error.name === 'AbortError';
          lastError = isTimeout
            ? `Hết thời gian chờ (${timeoutMs}ms)`
            : 'Lỗi kết nối Gemini.';
          this.recordFailure(key.id, isTimeout ? 'TIMEOUT' : 'ERROR', lastError);
        } finally {
          clearTimeout(timer);
        }
      }
    }

    return {
      ok: false,
      text: null,
      model,
      latencyMs: Math.max(1, Date.now() - startedAt),
      message: lastError,
    };
  }
}
