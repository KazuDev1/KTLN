import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { getEncryptionKey } from '@common/utils/encryption-key';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  computeGeminiKeyFingerprint,
  DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  DEFAULT_GEMINI_TEMPERATURE,
  DEFAULT_GEMINI_TIMEOUT_MS,
  GEMINI_MODEL_PATTERN,
  getUsageDateKey,
  type KeyUsageEntry,
  LEGACY_DEFAULT_GEMINI_SYSTEM_PROMPTS,
  type StoredAiAssistantSettings,
  type StoredGeminiKey,
} from './gemini-settings';
import { GeminiUsageService } from './gemini-usage.service';
@Injectable()
export class GeminiNormalizationService {
  constructor(
    private readonly config: ConfigService,
    private readonly geminiUsage: GeminiUsageService,
  ) {}

  maskApiKey(rawKey: string): string {
    const trimmed = rawKey.trim();
    if (trimmed.length <= 10) {
      return '****';
    }
    return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
  }

  resolveStoredKeyFingerprint(item: StoredGeminiKey): string | null {
    if (typeof item.keyFingerprint === 'string' && item.keyFingerprint.trim()) {
      return item.keyFingerprint.trim();
    }
    try {
      const plaintext = decryptAes256Gcm(
        item.encryptedKey,
        getEncryptionKey(this.config),
      );
      return computeGeminiKeyFingerprint(plaintext);
    } catch {
      return null;
    }
  }

  getEnvFallbackKey(): string | undefined {
    const fromConfig =
      this.config.get<string>('integrations.geminiApiKey')?.trim() ?? '';
    const fromEnv = process.env.GEMINI_API_KEY?.trim() ?? '';
    return fromConfig || fromEnv || undefined;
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

  normalizeModel(raw: unknown, fallback: string): string {
    const candidate = typeof raw === 'string' ? raw.trim() : '';
    if (raw == null || (typeof raw === 'string' && !candidate)) {
      return this.geminiUsage.coerceActiveModel(fallback);
    }

    if (!GEMINI_MODEL_PATTERN.test(candidate)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'Tên model Gemini chỉ được chứa chữ cái, số, dấu chấm, gạch ngang hoặc gạch dưới.',
      });
    }
    return this.geminiUsage.coerceActiveModel(candidate);
  }

  normalizeTimeout(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null || raw === '') {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 2_000 || parsed > 60_000) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'Thời gian chờ phản hồi phải là số nguyên từ 2000 đến 60000 ms.',
      });
    }
    return parsed;
  }

  parseBoolean(raw: unknown, fallback: boolean): boolean {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return fallback;
  }

  normalizeSystemPrompt(raw: unknown, fallback: string): string {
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

  normalizeTemperature(raw: unknown, fallback: number): number {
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

  normalizeMaxOutputChars(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null || raw === '') {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 100 || parsed > 1000) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'Giới hạn ký tự khuyến nghị phải là số nguyên từ 100 đến 1000.',
      });
    }
    return parsed;
  }

  normalizeMaxOutputTokens(raw: unknown, fallback: number): number {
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

  readStoredFromRecord(
    recordValue?: Record<string, unknown> | null,
  ): StoredAiAssistantSettings {
    const value = recordValue ?? {};
    const defaultModel = this.geminiUsage.getDefaultModel();
    const defaultTimeout = this.getDefaultTimeoutMs();

    const enabled = this.parseBoolean(value.enabled, true);
    const rawModel =
      typeof value.model === 'string' &&
      GEMINI_MODEL_PATTERN.test(value.model.trim())
        ? this.geminiUsage.coerceActiveModel(value.model.trim())
        : defaultModel;
    const rawTimeout = Number(value.timeoutMs);
    const timeoutMs =
      Number.isInteger(rawTimeout) &&
      rawTimeout >= 2_000 &&
      rawTimeout <= 60_000
        ? rawTimeout
        : defaultTimeout;

    const rawPromptRaw =
      typeof value.systemPrompt === 'string' &&
      value.systemPrompt.trim().length >= 10
        ? value.systemPrompt.trim().slice(0, 3000)
        : DEFAULT_GEMINI_SYSTEM_PROMPT;
    const rawPrompt = LEGACY_DEFAULT_GEMINI_SYSTEM_PROMPTS.has(rawPromptRaw)
      ? DEFAULT_GEMINI_SYSTEM_PROMPT
      : rawPromptRaw;
    const rawTemperature = Number(value.temperature);
    const temperature =
      Number.isFinite(rawTemperature) &&
      rawTemperature >= 0 &&
      rawTemperature <= 1
        ? Math.round(rawTemperature * 100) / 100
        : DEFAULT_GEMINI_TEMPERATURE;
    const rawMaxChars = Number(value.maxOutputChars);
    const maxOutputChars =
      Number.isInteger(rawMaxChars) && rawMaxChars >= 100 && rawMaxChars <= 1000
        ? rawMaxChars
        : DEFAULT_GEMINI_MAX_OUTPUT_CHARS;
    const rawMaxTokens = Number(value.maxOutputTokens);
    const maxOutputTokens =
      Number.isInteger(rawMaxTokens) &&
      rawMaxTokens >= 128 &&
      rawMaxTokens <= 2048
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
          .map((item, index) => {
            const id = String(item.id).trim();
            const today = getUsageDateKey();
            const storedDate =
              typeof item.usageDate === 'string' && item.usageDate.trim()
                ? item.usageDate.trim()
                : today;
            const dbTodayRequests =
              storedDate === today &&
              typeof item.todayRequests === 'number' &&
              Number.isFinite(item.todayRequests)
                ? Math.max(0, Math.round(item.todayRequests))
                : 0;
            const dbTodayTokens =
              storedDate === today &&
              typeof item.todayTokens === 'number' &&
              Number.isFinite(item.todayTokens)
                ? Math.max(0, Math.round(item.todayTokens))
                : 0;
            const dbTotalRequests =
              typeof item.totalRequests === 'number' &&
              Number.isFinite(item.totalRequests)
                ? Math.max(0, Math.round(item.totalRequests))
                : 0;
            const dbTotalTokens =
              typeof item.totalTokens === 'number' &&
              Number.isFinite(item.totalTokens)
                ? Math.max(0, Math.round(item.totalTokens))
                : 0;

            const existingMem = this.geminiUsage.usageStats.get(id);
            const useDb =
              !existingMem || dbTotalRequests > existingMem.totalRequests;
            const resolvedUsage: KeyUsageEntry = useDb
              ? {
                  usageDate: today,
                  todayRequests: dbTodayRequests,
                  todayTokens: dbTodayTokens,
                  totalRequests: dbTotalRequests,
                  totalTokens: dbTotalTokens,
                }
              : existingMem.usageDate === today
                ? existingMem
                : {
                    usageDate: today,
                    todayRequests: 0,
                    todayTokens: 0,
                    totalRequests: existingMem.totalRequests,
                    totalTokens: existingMem.totalTokens,
                  };
            this.geminiUsage.usageStats.set(id, resolvedUsage);

            return {
              id,
              label:
                typeof item.label === 'string' && item.label.trim()
                  ? item.label.trim()
                  : `Key #${index + 1}`,
              encryptedKey: String(item.encryptedKey),
              ...(typeof item.keyFingerprint === 'string' &&
              item.keyFingerprint.trim()
                ? { keyFingerprint: item.keyFingerprint.trim() }
                : {}),
              maskedKey:
                typeof item.maskedKey === 'string' && item.maskedKey.trim()
                  ? item.maskedKey.trim()
                  : '****',
              enabled: this.parseBoolean(item.enabled, true),
              createdAt:
                typeof item.createdAt === 'string' && item.createdAt.trim()
                  ? item.createdAt
                  : new Date().toISOString(),
              usageDate: resolvedUsage.usageDate,
              todayRequests: resolvedUsage.todayRequests,
              todayTokens: resolvedUsage.todayTokens,
              totalRequests: resolvedUsage.totalRequests,
              totalTokens: resolvedUsage.totalTokens,
            };
          })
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
      usageSummary: this.geminiUsage.readUsageSummary(
        value.usageSummary,
        apiKeys,
        rawModel,
      ),
    };
  }
}
