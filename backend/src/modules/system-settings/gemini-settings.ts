import { createHash } from 'crypto';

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

export const LEGACY_DEFAULT_GEMINI_SYSTEM_PROMPTS = new Set([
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
  'IDLE' | 'OK' | 'QUOTA_EXCEEDED' | 'INVALID' | 'TIMEOUT' | 'ERROR';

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
      ? (
          payload as {
            usageMetadata?: {
              promptTokenCount?: unknown;
              candidatesTokenCount?: unknown;
              totalTokenCount?: unknown;
            };
          }
        ).usageMetadata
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

export function getUsageDateKey(now = new Date()): string {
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

export interface KeyHealthEntry {
  status: GeminiKeyRuntimeStatus;
  lastError: string | null;
  lastUsedAt: string | null;
  cooldownUntil: number | null;
}

export interface KeyUsageEntry {
  usageDate: string;
  todayRequests: number;
  todayTokens: number;
  totalRequests: number;
  totalTokens: number;
}

export const GEMINI_MODEL_PATTERN = /^[a-zA-Z0-9._-]{3,80}$/;

export const DEPRECATED_GEMINI_MODELS = new Set([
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
