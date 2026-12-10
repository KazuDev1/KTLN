import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomUUID } from 'crypto';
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
export const DEFAULT_GEMINI_MAX_OUTPUT_CHARS = 420;
export const DEFAULT_GEMINI_MAX_OUTPUT_TOKENS = 512;
const LEGACY_DEFAULT_GEMINI_SYSTEM_PROMPTS = new Set([
  [
    'Bạn là chuyên viên phân tích rủi ro tín dụng P2P của nền tảng PERA.',
    'Hãy viết đúng 1 đến 2 câu khuyến nghị thẩm định bằng tiếng Việt tự nhiên, súc tích (tối đa 260 ký tự) cho cán bộ phê duyệt.',
    'Quy tắc bắt buộc:',
    '- Chỉ dùng đúng các số liệu cung cấp bên dưới, không tự bịa số liệu mới.',
    '- Nêu 1-2 yếu tố nổi bật nhất (tích cực hoặc rủi ro) và gợi ý hành động thẩm định cụ thể (duyệt chuẩn, rà soát thu nhập/tài liệu, hay cân nhắc từ chối).',
    '- Chỉ trả về văn bản thuần, không markdown, không dấu *, không gạch đầu dòng, không mở đầu bằng "Khuyến nghị:".',
  ].join('\n'),
  [
    'Bạn là chuyên viên thẩm định tín dụng cao cấp của nền tảng cho vay P2P PERA.',
    'Hãy viết khuyến nghị thẩm định bằng tiếng Việt sắc sảo, tự nhiên, đúng 2 câu ngắn gọn (tối đa 320 ký tự) theo cấu trúc:',
    '- Câu 1: Nêu thẳng nhận định rủi ro và chỉ ra điểm nổi bật hoặc mâu thuẫn cốt lõi nhất giữa các chỉ số (PD, tỷ lệ trả nợ/thu nhập DTI, dư nợ/lịch sử trả nợ PERA, nhóm nợ, điểm tín dụng, chứng từ).',
    '- Câu 2: Đưa ra kết luận hành động dứt khoát (Duyệt chuẩn / Duyệt có điều kiện / Yêu cầu bổ sung hồ sơ / Cân nhắc từ chối) kèm đúng 1–2 việc cụ thể cán bộ cần xác minh.',
    'Quy tắc bắt buộc:',
    '- Chỉ dùng đúng số liệu được cung cấp, tuyệt đối không bịa thêm số liệu.',
    '- Viết số gọn kiểu Việt Nam: dùng ký hiệu "%" (ví dụ 56,8%, không viết chữ "phần trăm"), dùng "triệu/tháng" hoặc "triệu".',
    '- Tránh lặp cấu trúc sáo rỗng "Hồ sơ có... cần rà soát...".',
    '- Chỉ trả về văn bản thuần, không markdown, không dấu *, không gạch đầu dòng, không mở đầu bằng "Khuyến nghị:".',
  ].join('\n'),
]);

export const DEFAULT_GEMINI_SYSTEM_PROMPT = [
  'Bạn là chuyên viên thẩm định tín dụng cao cấp của nền tảng cho vay P2P PERA.',
  'Hãy viết khuyến nghị thẩm định bằng tiếng Việt sắc sảo, tự nhiên, dễ hiểu, đúng 2 câu ngắn gọn (tối đa 320 ký tự) theo cấu trúc:',
  '- Câu 1: Nêu thẳng nhận định rủi ro và chỉ ra điểm nổi bật hoặc mâu thuẫn cốt lõi nhất giữa các chỉ số (xác suất vỡ nợ, tỷ lệ trả nợ trên thu nhập, dư nợ hoặc lịch sử trả nợ PERA, nhóm nợ, điểm tín dụng, chứng từ).',
  '- Câu 2: Đưa ra kết luận hành động dứt khoát (Duyệt chuẩn / Duyệt có điều kiện / Yêu cầu bổ sung hồ sơ / Cân nhắc từ chối) kèm đúng 1–2 việc cụ thể cán bộ cần xác minh.',
  'Quy tắc bắt buộc:',
  '- Dùng hoàn toàn tiếng Việt dễ hiểu; tuyệt đối không dùng từ viết tắt tiếng Anh như "PD", "DTI", "XGBoost" — hãy viết rõ "xác suất vỡ nợ", "tỷ lệ trả nợ trên thu nhập", "xác thực danh tính".',
  '- Chỉ dùng đúng số liệu được cung cấp, tuyệt đối không bịa thêm số liệu.',
  '- Viết số gọn kiểu Việt Nam: dùng ký hiệu "%" (ví dụ 56,8%, không viết chữ "phần trăm"), dùng "triệu/tháng" hoặc "triệu".',
  '- Tránh lặp cấu trúc sáo rỗng "Hồ sơ có... cần rà soát...".',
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

export interface GeminiTokenUsage {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
}

export function extractGeminiUsage(payload: unknown): GeminiTokenUsage {
  const meta =
    payload && typeof payload === 'object'
      ? (payload as {
          usageMetadata?: {
            promptTokenCount?: unknown;
            candidatesTokenCount?: unknown;
            totalTokenCount?: unknown;
          };
        }).usageMetadata
      : undefined;

  const promptTokens =
    typeof meta?.promptTokenCount === 'number' &&
    Number.isFinite(meta.promptTokenCount) &&
    meta.promptTokenCount >= 0
      ? Math.round(meta.promptTokenCount)
      : 0;
  const candidatesTokens =
    typeof meta?.candidatesTokenCount === 'number' &&
    Number.isFinite(meta.candidatesTokenCount) &&
    meta.candidatesTokenCount >= 0
      ? Math.round(meta.candidatesTokenCount)
      : 0;
  const rawTotal =
    typeof meta?.totalTokenCount === 'number' &&
    Number.isFinite(meta.totalTokenCount) &&
    meta.totalTokenCount >= 0
      ? Math.round(meta.totalTokenCount)
      : 0;
  const totalTokens = rawTotal > 0 ? rawTotal : promptTokens + candidatesTokens;
  return { promptTokens, candidatesTokens, totalTokens };
}

function getUsageDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export interface StoredGeminiKey {
  id: string;
  label: string;
  encryptedKey: string;
  keyFingerprint?: string;
  maskedKey: string;
  enabled: boolean;
  createdAt: string;
  usageDate?: string;
  todayRequests?: number;
  todayTokens?: number;
  totalRequests?: number;
  totalTokens?: number;
}

export function computeGeminiKeyFingerprint(rawKey: string): string {
  return createHash('sha256').update(rawKey.trim()).digest('hex');
}

export interface StoredModelUsageEntry {
  model: string;
  usageDate: string;
  todayRequests: number;
  todayPromptTokens: number;
  todayCandidatesTokens: number;
  todayTokens: number;
  totalRequests: number;
  totalPromptTokens: number;
  totalCandidatesTokens: number;
  totalTokens: number;
  lastUsedAt: string | null;
}

export interface StoredDailyUsageEntry {
  date: string;
  requests: number;
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
}

export interface StoredAiUsageSummary {
  usageDate: string;
  todayRequests: number;
  todayPromptTokens: number;
  todayCandidatesTokens: number;
  todayTokens: number;
  totalRequests: number;
  totalPromptTokens: number;
  totalCandidatesTokens: number;
  totalTokens: number;
  lastUsedAt: string | null;
  modelStats: StoredModelUsageEntry[];
  dailyStats: StoredDailyUsageEntry[];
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
  usageSummary?: StoredAiUsageSummary;
}

export interface PublicGeminiKeyItem {
  id: string;
  label: string;
  maskedKey: string;
  keyFingerprint: string | null;
  enabled: boolean;
  createdAt: string;
  runtimeStatus: GeminiKeyRuntimeStatus;
  lastError: string | null;
  lastUsedAt: string | null;
  cooldownUntil: string | null;
  todayRequests: number;
  todayTokens: number;
  totalRequests: number;
  totalTokens: number;
}

export interface PublicAiUsageModelItem {
  model: string;
  todayRequests: number;
  todayPromptTokens: number;
  todayCandidatesTokens: number;
  todayTokens: number;
  totalRequests: number;
  totalPromptTokens: number;
  totalCandidatesTokens: number;
  totalTokens: number;
  lastUsedAt: string | null;
}

export interface PublicAiUsageDailyItem {
  date: string;
  requests: number;
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
}

export interface PublicAiUsageSummary {
  usageDate: string;
  todayRequests: number;
  todayPromptTokens: number;
  todayCandidatesTokens: number;
  todayTokens: number;
  totalRequests: number;
  totalPromptTokens: number;
  totalCandidatesTokens: number;
  totalTokens: number;
  lastUsedAt: string | null;
  modelStats: PublicAiUsageModelItem[];
  dailyStats: PublicAiUsageDailyItem[];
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
  usageSummary: PublicAiUsageSummary;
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
  usage?: GeminiTokenUsage;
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
  usage?: GeminiTokenUsage;
}

interface KeyHealthEntry {
  status: GeminiKeyRuntimeStatus;
  lastError: string | null;
  lastUsedAt: string | null;
  cooldownUntil: number | null;
}

interface KeyUsageEntry {
  usageDate: string;
  todayRequests: number;
  todayTokens: number;
  totalRequests: number;
  totalTokens: number;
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

export function extractGoogleErrorMessage(bodyText: string): string | null {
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
  private readonly usageStats = new Map<string, KeyUsageEntry>();
  private aggregateUsage: StoredAiUsageSummary | null = null;
  private lastActiveModel: string | null = null;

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

  private resolveStoredKeyFingerprint(item: StoredGeminiKey): string | null {
    if (typeof item.keyFingerprint === 'string' && item.keyFingerprint.trim()) {
      return item.keyFingerprint.trim();
    }
    try {
      const plaintext = decryptAes256Gcm(
        item.encryptedKey,
        this.getEncryptionKey(),
      );
      return computeGeminiKeyFingerprint(plaintext);
    } catch {
      return null;
    }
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

    const rawPromptRaw =
      typeof value.systemPrompt === 'string' && value.systemPrompt.trim().length >= 10
        ? value.systemPrompt.trim().slice(0, 3000)
        : DEFAULT_GEMINI_SYSTEM_PROMPT;
    const rawPrompt = LEGACY_DEFAULT_GEMINI_SYSTEM_PROMPTS.has(rawPromptRaw)
      ? DEFAULT_GEMINI_SYSTEM_PROMPT
      : rawPromptRaw;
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

            const existingMem = this.usageStats.get(id);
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
            this.usageStats.set(id, resolvedUsage);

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
      usageSummary: this.readUsageSummary(value.usageSummary, apiKeys, rawModel),
    };
  }

  private createEmptyUsageSummary(today = getUsageDateKey()): StoredAiUsageSummary {
    return {
      usageDate: today,
      todayRequests: 0,
      todayPromptTokens: 0,
      todayCandidatesTokens: 0,
      todayTokens: 0,
      totalRequests: 0,
      totalPromptTokens: 0,
      totalCandidatesTokens: 0,
      totalTokens: 0,
      lastUsedAt: null,
      modelStats: [],
      dailyStats: [],
    };
  }

  private toNonNegativeInt(raw: unknown): number {
    return typeof raw === 'number' && Number.isFinite(raw)
      ? Math.max(0, Math.round(raw))
      : 0;
  }

  private readUsageSummary(
    rawSummary: unknown,
    apiKeys: StoredGeminiKey[],
    fallbackModel: string,
  ): StoredAiUsageSummary {
    const today = getUsageDateKey();
    const record =
      rawSummary && typeof rawSummary === 'object' && !Array.isArray(rawSummary)
        ? (rawSummary as Record<string, unknown>)
        : null;

    let fromDb: StoredAiUsageSummary;
    if (record) {
      const storedDate =
        typeof record.usageDate === 'string' && record.usageDate.trim()
          ? record.usageDate.trim()
          : today;
      const sameDay = storedDate === today;
      const modelStats: StoredModelUsageEntry[] = Array.isArray(record.modelStats)
        ? record.modelStats
            .filter(
              (item): item is Record<string, unknown> =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as Record<string, unknown>).model === 'string' &&
                Boolean((item as Record<string, unknown>).model),
            )
            .map((item) => {
              const entryDate =
                typeof item.usageDate === 'string' && item.usageDate.trim()
                  ? item.usageDate.trim()
                  : storedDate;
              const entrySameDay = entryDate === today;
              return {
                model: String(item.model).trim(),
                usageDate: today,
                todayRequests: entrySameDay
                  ? this.toNonNegativeInt(item.todayRequests)
                  : 0,
                todayPromptTokens: entrySameDay
                  ? this.toNonNegativeInt(item.todayPromptTokens)
                  : 0,
                todayCandidatesTokens: entrySameDay
                  ? this.toNonNegativeInt(item.todayCandidatesTokens)
                  : 0,
                todayTokens: entrySameDay
                  ? this.toNonNegativeInt(item.todayTokens)
                  : 0,
                totalRequests: this.toNonNegativeInt(item.totalRequests),
                totalPromptTokens: this.toNonNegativeInt(item.totalPromptTokens),
                totalCandidatesTokens: this.toNonNegativeInt(
                  item.totalCandidatesTokens,
                ),
                totalTokens: this.toNonNegativeInt(item.totalTokens),
                lastUsedAt:
                  typeof item.lastUsedAt === 'string' && item.lastUsedAt.trim()
                    ? item.lastUsedAt
                    : null,
              };
            })
        : [];

      const dailyStats: StoredDailyUsageEntry[] = Array.isArray(record.dailyStats)
        ? record.dailyStats
            .filter(
              (item): item is Record<string, unknown> =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as Record<string, unknown>).date === 'string' &&
                Boolean((item as Record<string, unknown>).date),
            )
            .map((item) => ({
              date: String(item.date).trim(),
              requests: this.toNonNegativeInt(item.requests),
              promptTokens: this.toNonNegativeInt(item.promptTokens),
              candidatesTokens: this.toNonNegativeInt(item.candidatesTokens),
              totalTokens: this.toNonNegativeInt(item.totalTokens),
            }))
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(-30)
        : [];

      fromDb = {
        usageDate: today,
        todayRequests: sameDay ? this.toNonNegativeInt(record.todayRequests) : 0,
        todayPromptTokens: sameDay
          ? this.toNonNegativeInt(record.todayPromptTokens)
          : 0,
        todayCandidatesTokens: sameDay
          ? this.toNonNegativeInt(record.todayCandidatesTokens)
          : 0,
        todayTokens: sameDay ? this.toNonNegativeInt(record.todayTokens) : 0,
        totalRequests: this.toNonNegativeInt(record.totalRequests),
        totalPromptTokens: this.toNonNegativeInt(record.totalPromptTokens),
        totalCandidatesTokens: this.toNonNegativeInt(record.totalCandidatesTokens),
        totalTokens: this.toNonNegativeInt(record.totalTokens),
        lastUsedAt:
          typeof record.lastUsedAt === 'string' && record.lastUsedAt.trim()
            ? record.lastUsedAt
            : null,
        modelStats,
        dailyStats,
      };
    } else {
      // Seed initial aggregate summary from existing key counters when migrating legacy records.
      const totalRequests = apiKeys.reduce(
        (sum, item) => sum + (item.totalRequests ?? 0),
        0,
      );
      const totalTokens = apiKeys.reduce(
        (sum, item) => sum + (item.totalTokens ?? 0),
        0,
      );
      const todayRequests = apiKeys.reduce(
        (sum, item) => sum + (item.todayRequests ?? 0),
        0,
      );
      const todayTokens = apiKeys.reduce(
        (sum, item) => sum + (item.todayTokens ?? 0),
        0,
      );
      fromDb = this.createEmptyUsageSummary(today);
      if (totalRequests > 0 || totalTokens > 0) {
        const seededModel = this.coerceActiveModel(fallbackModel);
        fromDb.todayRequests = todayRequests;
        fromDb.todayTokens = todayTokens;
        fromDb.totalRequests = totalRequests;
        fromDb.totalTokens = totalTokens;
        fromDb.modelStats = [
          {
            model: seededModel,
            usageDate: today,
            todayRequests,
            todayPromptTokens: 0,
            todayCandidatesTokens: 0,
            todayTokens,
            totalRequests,
            totalPromptTokens: 0,
            totalCandidatesTokens: 0,
            totalTokens,
            lastUsedAt: null,
          },
        ];
        if (todayRequests > 0 || todayTokens > 0) {
          fromDb.dailyStats = [
            {
              date: today,
              requests: todayRequests,
              promptTokens: 0,
              candidatesTokens: 0,
              totalTokens: todayTokens,
            },
          ];
        }
      }
    }

    this.lastActiveModel = fallbackModel;
    const mem = this.aggregateUsage;
    const useDb =
      !mem ||
      fromDb.totalTokens > mem.totalTokens ||
      fromDb.totalRequests > mem.totalRequests;
    const resolved = useDb ? fromDb : this.rollAggregateSummaryDate(mem, today);
    this.aggregateUsage = resolved;
    return resolved;
  }

  private rollAggregateSummaryDate(
    summary: StoredAiUsageSummary,
    today = getUsageDateKey(),
  ): StoredAiUsageSummary {
    if (summary.usageDate === today) {
      return summary;
    }
    return {
      ...summary,
      usageDate: today,
      todayRequests: 0,
      todayPromptTokens: 0,
      todayCandidatesTokens: 0,
      todayTokens: 0,
      modelStats: summary.modelStats.map((entry) =>
        entry.usageDate === today
          ? entry
          : {
              ...entry,
              usageDate: today,
              todayRequests: 0,
              todayPromptTokens: 0,
              todayCandidatesTokens: 0,
              todayTokens: 0,
            },
      ),
    };
  }

  private toPublicUsageSummary(summary: StoredAiUsageSummary): PublicAiUsageSummary {
    const rolled = this.rollAggregateSummaryDate(summary);
    return {
      usageDate: rolled.usageDate,
      todayRequests: rolled.todayRequests,
      todayPromptTokens: rolled.todayPromptTokens,
      todayCandidatesTokens: rolled.todayCandidatesTokens,
      todayTokens: rolled.todayTokens,
      totalRequests: rolled.totalRequests,
      totalPromptTokens: rolled.totalPromptTokens,
      totalCandidatesTokens: rolled.totalCandidatesTokens,
      totalTokens: rolled.totalTokens,
      lastUsedAt: rolled.lastUsedAt,
      modelStats: [...rolled.modelStats]
        .sort(
          (a, b) =>
            b.totalTokens - a.totalTokens ||
            b.totalRequests - a.totalRequests ||
            a.model.localeCompare(b.model),
        )
        .map((entry) => ({
          model: entry.model,
          todayRequests: entry.todayRequests,
          todayPromptTokens: entry.todayPromptTokens,
          todayCandidatesTokens: entry.todayCandidatesTokens,
          todayTokens: entry.todayTokens,
          totalRequests: entry.totalRequests,
          totalPromptTokens: entry.totalPromptTokens,
          totalCandidatesTokens: entry.totalCandidatesTokens,
          totalTokens: entry.totalTokens,
          lastUsedAt: entry.lastUsedAt,
        })),
      dailyStats: [...rolled.dailyStats].sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  private toPublicSettingsValue(
    stored: StoredAiAssistantSettings,
  ): PublicAiAssistantSettingsValue {
    const liveSummary =
      this.aggregateUsage ??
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
      envFallbackConfigured: Boolean(this.getEnvFallbackKey()),
      apiKeys: stored.apiKeys.map((item) => this.toPublicKeyItem(item)),
      usageSummary: this.toPublicUsageSummary(liveSummary),
    };
  }

  private toPublicKeyItem(item: StoredGeminiKey): PublicGeminiKeyItem {
    const health = this.runtimeHealth.get(item.id);
    const now = Date.now();
    const activeCooldownUntil =
      health?.cooldownUntil && health.cooldownUntil > now
        ? new Date(health.cooldownUntil).toISOString()
        : null;
    const today = getUsageDateKey();
    const memUsage = this.usageStats.get(item.id);
    const sameDay = (memUsage?.usageDate ?? item.usageDate) === today;

    return {
      id: item.id,
      label: item.label,
      maskedKey: item.maskedKey,
      keyFingerprint: this.resolveStoredKeyFingerprint(item),
      enabled: item.enabled,
      createdAt: item.createdAt,
      runtimeStatus: health?.status ?? 'IDLE',
      lastError: health?.lastError ?? null,
      lastUsedAt: health?.lastUsedAt ?? null,
      cooldownUntil: activeCooldownUntil,
      todayRequests: sameDay ? (memUsage?.todayRequests ?? item.todayRequests ?? 0) : 0,
      todayTokens: sameDay ? (memUsage?.todayTokens ?? item.todayTokens ?? 0) : 0,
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
    const stored = this.readStoredFromRecord(record?.value);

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
    const seenFingerprints = new Map<string, string>();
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
          this.runtimeHealth.delete(requestedId);
          this.usageStats.delete(requestedId);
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

        const fingerprint = this.resolveStoredKeyFingerprint(previous);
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
          this.runtimeHealth.delete(requestedId);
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
      },
    )
      : existingStored.apiKeys;

    const activeIds = new Set(normalizedKeys.map((item) => item.id));
    for (const trackedId of Array.from(this.runtimeHealth.keys())) {
      if (trackedId !== 'env-fallback' && !activeIds.has(trackedId)) {
        this.runtimeHealth.delete(trackedId);
      }
    }
    for (const trackedId of Array.from(this.usageStats.keys())) {
      if (trackedId !== 'env-fallback' && !activeIds.has(trackedId)) {
        this.usageStats.delete(trackedId);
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
        this.aggregateUsage ??
        existingStored.usageSummary ??
        this.createEmptyUsageSummary(),
    };
    this.lastActiveModel = model;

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
      value: this.toPublicSettingsValue(savedStored),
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

  recordSuccess(
    keyId: string,
    usage?: Partial<GeminiTokenUsage>,
    model?: string,
  ): void {
    const today = getUsageDateKey();
    const nowIso = new Date().toISOString();
    const promptTokens = Math.max(0, Math.round(Number(usage?.promptTokens) || 0));
    const candidatesTokens = Math.max(
      0,
      Math.round(Number(usage?.candidatesTokens) || 0),
    );
    const rawTotal = Math.max(0, Math.round(Number(usage?.totalTokens) || 0));
    const tokensAdded = rawTotal > 0 ? rawTotal : promptTokens + candidatesTokens;
    const resolvedModel =
      (typeof model === 'string' && model.trim() ? model.trim() : null) ??
      this.lastActiveModel ??
      this.getDefaultModel();

    const baseSummary = this.rollAggregateSummaryDate(
      this.aggregateUsage ?? this.createEmptyUsageSummary(today),
      today,
    );
    const existingModelIdx = baseSummary.modelStats.findIndex(
      (entry) => entry.model === resolvedModel,
    );
    const nextModelStats = [...baseSummary.modelStats];
    if (existingModelIdx >= 0) {
      const prevModel = nextModelStats[existingModelIdx];
      nextModelStats[existingModelIdx] = {
        ...prevModel,
        usageDate: today,
        todayRequests: prevModel.todayRequests + 1,
        todayPromptTokens: prevModel.todayPromptTokens + promptTokens,
        todayCandidatesTokens: prevModel.todayCandidatesTokens + candidatesTokens,
        todayTokens: prevModel.todayTokens + tokensAdded,
        totalRequests: prevModel.totalRequests + 1,
        totalPromptTokens: prevModel.totalPromptTokens + promptTokens,
        totalCandidatesTokens: prevModel.totalCandidatesTokens + candidatesTokens,
        totalTokens: prevModel.totalTokens + tokensAdded,
        lastUsedAt: nowIso,
      };
    } else {
      nextModelStats.push({
        model: resolvedModel,
        usageDate: today,
        todayRequests: 1,
        todayPromptTokens: promptTokens,
        todayCandidatesTokens: candidatesTokens,
        todayTokens: tokensAdded,
        totalRequests: 1,
        totalPromptTokens: promptTokens,
        totalCandidatesTokens: candidatesTokens,
        totalTokens: tokensAdded,
        lastUsedAt: nowIso,
      });
    }

    const nextDailyStats = [...baseSummary.dailyStats];
    const existingDayIdx = nextDailyStats.findIndex((entry) => entry.date === today);
    if (existingDayIdx >= 0) {
      const prevDay = nextDailyStats[existingDayIdx];
      nextDailyStats[existingDayIdx] = {
        ...prevDay,
        requests: prevDay.requests + 1,
        promptTokens: prevDay.promptTokens + promptTokens,
        candidatesTokens: prevDay.candidatesTokens + candidatesTokens,
        totalTokens: prevDay.totalTokens + tokensAdded,
      };
    } else {
      nextDailyStats.push({
        date: today,
        requests: 1,
        promptTokens,
        candidatesTokens,
        totalTokens: tokensAdded,
      });
    }

    const nextSummary: StoredAiUsageSummary = {
      usageDate: today,
      todayRequests: baseSummary.todayRequests + 1,
      todayPromptTokens: baseSummary.todayPromptTokens + promptTokens,
      todayCandidatesTokens: baseSummary.todayCandidatesTokens + candidatesTokens,
      todayTokens: baseSummary.todayTokens + tokensAdded,
      totalRequests: baseSummary.totalRequests + 1,
      totalPromptTokens: baseSummary.totalPromptTokens + promptTokens,
      totalCandidatesTokens: baseSummary.totalCandidatesTokens + candidatesTokens,
      totalTokens: baseSummary.totalTokens + tokensAdded,
      lastUsedAt: nowIso,
      modelStats: nextModelStats,
      dailyStats: nextDailyStats.sort((a, b) => a.date.localeCompare(b.date)).slice(-30),
    };
    this.aggregateUsage = nextSummary;

    const isPersistedDbKey =
      Boolean(keyId) && keyId !== 'env-fallback' && keyId !== '__unsaved__';

    if (isPersistedDbKey) {
      this.runtimeHealth.set(keyId, {
        status: 'OK',
        lastError: null,
        lastUsedAt: nowIso,
        cooldownUntil: null,
      });

      const prev = this.usageStats.get(keyId);
      const sameDay = prev?.usageDate === today;
      const nextUsage: KeyUsageEntry = {
        usageDate: today,
        todayRequests: (sameDay ? prev!.todayRequests : 0) + 1,
        todayTokens: (sameDay ? prev!.todayTokens : 0) + tokensAdded,
        totalRequests: (prev?.totalRequests ?? 0) + 1,
        totalTokens: (prev?.totalTokens ?? 0) + tokensAdded,
      };
      this.usageStats.set(keyId, nextUsage);

      if (
        typeof (this.settings as { updateOne?: unknown }).updateOne === 'function'
      ) {
        const updateOp = this.settings.updateOne(
          { section: 'ai-assistant', 'value.apiKeys.id': keyId },
          {
            $set: {
              'value.apiKeys.$.usageDate': nextUsage.usageDate,
              'value.apiKeys.$.todayRequests': nextUsage.todayRequests,
              'value.apiKeys.$.todayTokens': nextUsage.todayTokens,
              'value.apiKeys.$.totalRequests': nextUsage.totalRequests,
              'value.apiKeys.$.totalTokens': nextUsage.totalTokens,
              'value.usageSummary': nextSummary,
            },
          },
        );
        if (updateOp && typeof updateOp.exec === 'function') {
          void updateOp.exec().catch(() => undefined);
        }
      }
      return;
    }

    if (
      typeof (this.settings as { updateOne?: unknown }).updateOne === 'function'
    ) {
      const updateOp = this.settings.updateOne(
        { section: 'ai-assistant' },
        {
          $set: {
            'value.usageSummary': nextSummary,
          },
        },
      );
      if (updateOp && typeof updateOp.exec === 'function') {
        void updateOp.exec().catch(() => undefined);
      }
    }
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
          const payload =
            typeof response.json === 'function'
              ? await response.json().catch(() => null)
              : null;
          const usage = extractGeminiUsage(payload);
          this.recordSuccess(requestedKeyId ?? '__unsaved__', usage, model);
          return {
            ok: true,
            status: 'OK',
            httpStatus: response.status,
            latencyMs,
            model,
            usage,
            message: `Kết nối Gemini (${model}) thành công trong ${latencyMs}ms${usage.totalTokens > 0 ? ` (${usage.totalTokens} token)` : ''}.`,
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
      '- Xác suất vỡ nợ dự báo: 14.2% | Mức rủi ro: Trung bình',
      '- Khoản vay: 30.0 triệu VND | Kỳ hạn: 12 tháng | Lãi suất: 16.5%/năm | Mục đích: Mở rộng kinh doanh',
      '- Thu nhập tháng: 18.0 triệu VND | Tỷ lệ khoản vay trên thu nhập năm: 13.9%',
      '- Nghĩa vụ trả nợ ước tính khoản này: 2.73 triệu VND/tháng | Tỷ lệ trả nợ trên thu nhập tháng: 15.2%',
      '- Tuổi: 31 | Thâm niên làm việc: 4 năm | Nhà ở: Thuê nhà | Lịch sử tín dụng: 5 năm',
      '- Điểm tín dụng nội bộ: 645 (Tốt) | Nhóm nợ: 1 | Hạn mức theo hạng: trần mỗi khoản 60 triệu, tổng hạn mức 120 triệu',
      '- Lịch sử vay trên PERA: đang mở/gọi vốn 0 khoản (dư nợ hiện tại 0.0 triệu); đã tất toán 1 khoản; đã thanh toán 6 kỳ nợ',
      '- Xác minh hồ sơ: Xác thực danh tính (eKYC): Đã xác thực | Tài liệu chứng minh đã nộp: 2 tệp (2 tài liệu PDF)',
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
            usageMetadata?: unknown;
          };
          const usage = extractGeminiUsage(payload);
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

          this.recordSuccess(key.id, usage, model);
          return {
            ok: true,
            text: cleaned,
            model,
            keyLabel: key.label,
            latencyMs: Math.max(1, Date.now() - startedAt),
            usage,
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
