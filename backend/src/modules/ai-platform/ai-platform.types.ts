import { createHash } from 'crypto';

export type AiAdapterType = 'gemini' | 'cloudflare' | 'openai_compatible';
export type AiAuthType = 'api_key' | 'bearer' | 'custom_header' | 'none';
export type AiBillingMode = 'free' | 'paid' | 'mixed';
export type AiCredentialRotationStrategy =
  'priority' | 'round_robin' | 'healthy_first';
export type AiCredentialRuntimeStatus =
  'IDLE' | 'OK' | 'QUOTA_EXCEEDED' | 'INVALID' | 'TIMEOUT' | 'ERROR';
export type AiModelType = 'chat' | 'reasoning' | 'embedding' | 'vision';
export type AiTaskKey = 'general' | 'loan_recommendation' | 'staff_chatbot';

export type AiNormalizedErrorCategory =
  | 'AUTH_ERROR'
  | 'RATE_LIMIT'
  | 'PROVIDER_ERROR'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'INVALID_MODEL'
  | 'INVALID_REQUEST'
  | 'CAPABILITY_MISMATCH'
  | 'UNKNOWN';

export interface AiModelCapabilities {
  streaming: boolean;
  vision: boolean;
  toolCalling: boolean;
  structuredOutput: boolean;
  embeddings?: boolean;
}

export interface AiRateLimitConfig {
  cooldown429Ms: number;
  cooldownErrorMs: number;
  cooldownInvalidMs: number;
  requestsPerMinute?: number;
}

export interface AiProviderConfigMetadata {
  accountId?: string;
  authHeaderName?: string;
  authPrefix?: string;
  presetCode?: string;
  note?: string;
}

export interface AiProviderRuntime {
  id: string;
  code: string;
  name: string;
  adapterType: AiAdapterType;
  baseUrl: string;
  authType: AiAuthType;
  customHeaders: Record<string, string>;
  defaultModelId: string;
  priority: number;
  timeoutMs: number;
  maxRetries: number;
  rateLimitConfig: AiRateLimitConfig;
  billingMode: AiBillingMode;
  allowPaidFallback: boolean;
  enabled: boolean;
  providerConfig: AiProviderConfigMetadata;
}

export interface AiCredentialRuntime {
  id: string;
  providerId: string;
  label: string;
  secret: string;
  maskedSecret: string;
  accountId?: string;
  priority: number;
  enabled: boolean;
  source: 'database' | 'env';
  lastStatus: AiCredentialRuntimeStatus;
  requestCount: number;
  successCount: number;
  failedCount: number;
  cooldownUntilMs: number | null;
}

export interface AiModelRuntime {
  id: string;
  providerId: string;
  modelId: string;
  name: string;
  modelType: AiModelType;
  contextWindow: number;
  maxOutputTokens: number;
  defaultTemperature: number;
  capabilities: AiModelCapabilities;
  enabled: boolean;
  isDefault: boolean;
  priority: number;
  source: 'synced' | 'manual' | 'preset';
  billingTier: 'free' | 'paid';
}

export interface AiFallbackTarget {
  providerId: string;
  modelId: string;
}

export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AiToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AiNormalizedMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: AiToolCall[];
  toolCallId?: string;
  toolName?: string;
  rawParts?: unknown[];
}

export interface AiNormalizedUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  available: boolean;
}

export interface AiNormalizedResponse {
  text: string;
  modelId: string;
  finishReason?: string;
  usage: AiNormalizedUsage;
  toolCalls?: AiToolCall[];
  rawParts?: unknown[];
}

export interface AiStreamEvent {
  type: 'delta' | 'done' | 'error';
  delta?: string;
  usage?: AiNormalizedUsage;
  error?: AiNormalizedError;
}

export interface AiNormalizedError {
  category: AiNormalizedErrorCategory;
  httpStatus?: number;
  message: string;
  retryableSameProvider: boolean;
  fallbackAllowed: boolean;
  invalidateCredential: boolean;
  rateLimited: boolean;
  availableModels?: string[];
}

export interface AiDiscoveredModel {
  modelId: string;
  name: string;
  modelType: AiModelType;
  contextWindow: number;
  maxOutputTokens: number;
  capabilities: AiModelCapabilities;
}

export interface AiAdapterGenerateInput {
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
  provider: AiProviderRuntime;
  credential?: AiCredentialRuntime;
  modelId: string;
  systemPrompt?: string;
  messages: AiNormalizedMessage[];
  tools?: AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface AiAdapterTestInput {
  provider: AiProviderRuntime;
  credential?: AiCredentialRuntime;
  modelId?: string;
  timeoutMs?: number;
}

export interface AiAdapterTestResult {
  ok: boolean;
  status: AiCredentialRuntimeStatus;
  httpStatus?: number;
  latencyMs: number;
  modelId: string;
  message: string;
  usage?: AiNormalizedUsage;
  availableModels?: string[];
}

export interface AiAdapterListModelsInput {
  provider: AiProviderRuntime;
  credential?: AiCredentialRuntime;
  timeoutMs?: number;
}

export interface AiProviderAdapter {
  readonly adapterType: AiAdapterType;
  readonly capabilities: AiModelCapabilities;
  validateConfig(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): void;
  resolveEffectiveBaseUrl(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): string;
  resolveQuotaPoolKey(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
  ): string;
  testConnection(input: AiAdapterTestInput): Promise<AiAdapterTestResult>;
  listModels(input: AiAdapterListModelsInput): Promise<AiDiscoveredModel[]>;
  generate(input: AiAdapterGenerateInput): Promise<AiNormalizedResponse>;
  stream?(input: AiAdapterGenerateInput): AsyncIterable<AiStreamEvent>;
  normalizeResponse(raw: unknown, modelId: string): AiNormalizedResponse;
  normalizeError(
    error: unknown,
    httpStatus?: number,
    bodyText?: string,
  ): AiNormalizedError;
}

export interface AiProviderPreset {
  code: string;
  name: string;
  adapterType: AiAdapterType;
  defaultBaseUrl: string;
  authType: AiAuthType;
  billingMode: AiBillingMode;
  defaultModelId: string;
  readyOutOfBox: boolean;
  note: string;
  defaultModels: Array<{
    modelId: string;
    name: string;
    modelType: AiModelType;
    contextWindow: number;
    maxOutputTokens: number;
    capabilities: AiModelCapabilities;
    billingTier: 'free' | 'paid';
  }>;
}

export const CLOUDFLARE_BASE_URL_TEMPLATE =
  'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1';

export const DEFAULT_GEMINI_BASE_URL =
  'https://generativelanguage.googleapis.com/v1beta';

export const DEFAULT_RATE_LIMIT_CONFIG: AiRateLimitConfig = {
  cooldown429Ms: 60_000,
  cooldownErrorMs: 30_000,
  cooldownInvalidMs: 10 * 60_000,
};

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    code: 'gemini',
    name: 'Google Gemini',
    adapterType: 'gemini',
    defaultBaseUrl: DEFAULT_GEMINI_BASE_URL,
    authType: 'api_key',
    billingMode: 'free',
    defaultModelId: 'gemini-3.5-flash-lite',
    readyOutOfBox: true,
    note: 'Hỗ trợ AI Studio (AIza...) và Vertex AI Express (AQ.). Tự xoay vòng nhiều API Key.',
    defaultModels: [
      {
        modelId: 'gemini-3.5-flash-lite',
        name: 'Gemini 3.5 Flash-Lite',
        modelType: 'chat',
        contextWindow: 1_048_576,
        maxOutputTokens: 8_192,
        capabilities: {
          streaming: true,
          vision: true,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
      {
        modelId: 'gemini-3.8-flash',
        name: 'Gemini 3.8 Flash',
        modelType: 'reasoning',
        contextWindow: 1_048_576,
        maxOutputTokens: 8_192,
        capabilities: {
          streaming: true,
          vision: true,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
      {
        modelId: 'gemini-flash-lite-latest',
        name: 'Gemini Flash-Lite Latest',
        modelType: 'chat',
        contextWindow: 1_048_576,
        maxOutputTokens: 8_192,
        capabilities: {
          streaming: true,
          vision: true,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
    ],
  },
  {
    code: 'cloudflare',
    name: 'Cloudflare Workers AI',
    adapterType: 'cloudflare',
    defaultBaseUrl: CLOUDFLARE_BASE_URL_TEMPLATE,
    authType: 'bearer',
    billingMode: 'free',
    defaultModelId: '@cf/openai/gpt-oss-20b',
    readyOutOfBox: true,
    note: 'Endpoint OpenAI-compatible theo Account ID: https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1',
    defaultModels: [
      {
        modelId: '@cf/openai/gpt-oss-20b',
        name: 'OpenAI GPT-OSS 20B',
        modelType: 'reasoning',
        contextWindow: 128_000,
        maxOutputTokens: 4_096,
        capabilities: {
          streaming: true,
          vision: false,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
      {
        modelId: '@cf/openai/gpt-oss-120b',
        name: 'OpenAI GPT-OSS 120B',
        modelType: 'reasoning',
        contextWindow: 128_000,
        maxOutputTokens: 4_096,
        capabilities: {
          streaming: true,
          vision: false,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
      {
        modelId: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        name: 'Meta Llama 3.3 70B Instruct FP8 Fast',
        modelType: 'chat',
        contextWindow: 128_000,
        maxOutputTokens: 4_096,
        capabilities: {
          streaming: true,
          vision: false,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
    ],
  },
  {
    code: 'openai',
    name: 'OpenAI',
    adapterType: 'openai_compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    authType: 'bearer',
    billingMode: 'paid',
    defaultModelId: 'gpt-4o-mini',
    readyOutOfBox: true,
    note: 'OpenAI Platform API (trả phí theo usage; tắt tự fallback trả phí mặc định).',
    defaultModels: [
      {
        modelId: 'gpt-4o-mini',
        name: 'GPT-4o mini',
        modelType: 'chat',
        contextWindow: 128_000,
        maxOutputTokens: 16_384,
        capabilities: {
          streaming: true,
          vision: true,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'paid',
      },
    ],
  },
  {
    code: 'deepseek',
    name: 'DeepSeek',
    adapterType: 'openai_compatible',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    authType: 'bearer',
    billingMode: 'paid',
    defaultModelId: 'deepseek-chat',
    readyOutOfBox: true,
    note: 'DeepSeek OpenAI-compatible API (deepseek-chat, deepseek-reasoner).',
    defaultModels: [
      {
        modelId: 'deepseek-chat',
        name: 'DeepSeek Chat',
        modelType: 'chat',
        contextWindow: 64_000,
        maxOutputTokens: 8_192,
        capabilities: {
          streaming: true,
          vision: false,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'paid',
      },
    ],
  },
  {
    code: 'openrouter',
    name: 'OpenRouter',
    adapterType: 'openai_compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    authType: 'bearer',
    billingMode: 'mixed',
    defaultModelId: 'meta-llama/llama-3.3-70b-instruct:free',
    readyOutOfBox: true,
    note: 'Hỗ trợ nhiều model miễn phí và trả phí qua giao thức OpenAI-compatible.',
    defaultModels: [
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct:free',
        name: 'Llama 3.3 70B Instruct (Free)',
        modelType: 'chat',
        contextWindow: 131_072,
        maxOutputTokens: 4_096,
        capabilities: {
          streaming: true,
          vision: false,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
    ],
  },
  {
    code: 'groq',
    name: 'Groq',
    adapterType: 'openai_compatible',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    authType: 'bearer',
    billingMode: 'free',
    defaultModelId: 'llama-3.3-70b-versatile',
    readyOutOfBox: true,
    note: 'Groq OpenAI-compatible inference tốc độ cao (có free tier).',
    defaultModels: [
      {
        modelId: 'llama-3.3-70b-versatile',
        name: 'Llama 3.3 70B Versatile',
        modelType: 'chat',
        contextWindow: 128_000,
        maxOutputTokens: 8_192,
        capabilities: {
          streaming: true,
          vision: false,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
    ],
  },
  {
    code: 'ollama',
    name: 'Ollama (Local / Self-hosted)',
    adapterType: 'openai_compatible',
    defaultBaseUrl: 'http://localhost:11434/v1',
    authType: 'none',
    billingMode: 'free',
    defaultModelId: 'llama3.1:8b',
    readyOutOfBox: true,
    note: 'Chạy mô hình nội bộ qua Ollama OpenAI-compatible API, không cần API key.',
    defaultModels: [
      {
        modelId: 'llama3.1:8b',
        name: 'Llama 3.1 8B (Local)',
        modelType: 'chat',
        contextWindow: 128_000,
        maxOutputTokens: 4_096,
        capabilities: {
          streaming: true,
          vision: false,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'free',
      },
    ],
  },
  {
    code: 'custom_openai',
    name: 'Custom OpenAI-Compatible Provider',
    adapterType: 'openai_compatible',
    defaultBaseUrl: 'https://api.example.com/v1',
    authType: 'bearer',
    billingMode: 'mixed',
    defaultModelId: 'gpt-4o-mini',
    readyOutOfBox: true,
    note: 'Kết nối bất kỳ AI gateway hoặc nhà cung cấp chuẩn /chat/completions bằng cấu hình động.',
    defaultModels: [],
  },
  {
    code: 'anthropic',
    name: 'Anthropic Claude (Compatible Proxy)',
    adapterType: 'openai_compatible',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    authType: 'custom_header',
    billingMode: 'paid',
    defaultModelId: 'claude-3-5-haiku-latest',
    readyOutOfBox: true,
    note: 'Kiến trúc sẵn sàng cho native Anthropic Adapter; có thể chạy trước qua OpenAI-compatible endpoint/gateway.',
    defaultModels: [
      {
        modelId: 'claude-3-5-haiku-latest',
        name: 'Claude 3.5 Haiku',
        modelType: 'chat',
        contextWindow: 200_000,
        maxOutputTokens: 8_192,
        capabilities: {
          streaming: true,
          vision: true,
          toolCalling: true,
          structuredOutput: true,
        },
        billingTier: 'paid',
      },
    ],
  },
];

export function computeSecretFingerprint(rawSecret: string): string {
  return createHash('sha256').update(rawSecret.trim()).digest('hex');
}

export function maskSecretValue(rawSecret: string): string {
  const trimmed = rawSecret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '****';
  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

export function sanitizeAiSecretText(rawText: string): string {
  return rawText
    .replace(
      /AQ\.[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{8,}/g,
      '[redacted]',
    )
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getAiUsageDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
