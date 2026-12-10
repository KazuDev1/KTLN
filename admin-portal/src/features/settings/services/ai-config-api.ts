import { apiRequest } from "@/services/api-client";

export type AiAdapterType = "gemini" | "cloudflare" | "openai_compatible";
export type AiAuthType = "api_key" | "bearer" | "custom_header" | "none";
export type AiBillingMode = "free" | "paid" | "mixed";
export type AiCredentialRotationStrategy =
  | "priority"
  | "round_robin"
  | "healthy_first";
export type AiCredentialRuntimeStatus =
  | "IDLE"
  | "OK"
  | "QUOTA_EXCEEDED"
  | "INVALID"
  | "TIMEOUT"
  | "ERROR";
export type AiModelType = "chat" | "reasoning" | "embedding" | "vision";
export type AiTaskKey = "general" | "loan_recommendation" | "staff_chatbot";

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

export interface AiProviderItem {
  id: string;
  code: string;
  name: string;
  adapterType: AiAdapterType;
  baseUrl: string;
  effectiveBaseUrl?: string;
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
  capabilities?: AiModelCapabilities;
  credentialCount?: number;
  enabledCredentialCount?: number;
  lastTestAt: string | null;
  lastTestStatus: string | null;
  lastTestMessage: string | null;
}

export interface AiCredentialItem {
  id: string;
  providerId: string;
  label: string;
  maskedSecret: string;
  secretFingerprint?: string | null;
  accountId: string | null;
  priority: number;
  enabled: boolean;
  requestCount: number;
  successCount: number;
  failedCount: number;
  todayRequests: number;
  todayTokens: number;
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
  lastUsedAt: string | null;
  lastError: string | null;
  runtimeStatus: AiCredentialRuntimeStatus;
  cooldownUntil: string | null;
  createdAt: string | null;
}

export interface AiModelItem {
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
  source: "synced" | "manual" | "preset";
  billingTier: "free" | "paid";
}

export interface AiFallbackTarget {
  providerId: string;
  modelId: string;
}

export interface AiRoutingRuleItem {
  id: string;
  taskKey: AiTaskKey;
  label: string;
  description: string;
  enabled: boolean;
  primaryProviderId: string;
  primaryModelId: string;
  fallbackTargets: AiFallbackTarget[];
  rotationStrategy: AiCredentialRotationStrategy;
  temperature: number;
  maxTokens: number;
  maxOutputChars: number;
  timeoutMs: number;
  maxRetries: number;
  allowPaidFallback: boolean;
  systemPrompt: string;
  defaultSystemPrompt: string;
  requiredCapabilities: Partial<AiModelCapabilities>;
  updatedBy: string | null;
}

export interface AiProviderPresetItem {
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
    billingTier: "free" | "paid";
  }>;
}

export interface AiUsageLogItem {
  id: string;
  dateKey?: string;
  taskKey: string;
  providerId?: string;
  providerCode?: string;
  providerName: string;
  modelId: string;
  credentialLabel: string | null;
  ok?: boolean;
  errorCategory: string | null;
  httpStatus: number | null;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  tokenUsageAvailable?: boolean;
  errorMessage: string | null;
  isTest?: boolean;
  createdAt: string | null;
}

export interface AiUsageAnalyticsData {
  summary: {
    usageDate: string;
    totalRequests: number;
    successCount: number;
    errorCount: number;
    successRate: number;
    errorRate: number;
    avgLatencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    todayRequests: number;
    todayTokens: number;
    lastUsedAt: string | null;
  };
  byProvider: Array<{
    providerId: string;
    providerCode: string;
    providerName: string;
    requests: number;
    successCount: number;
    errorCount: number;
    avgLatencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  }>;
  byModel: Array<{
    providerId: string;
    providerName: string;
    modelId: string;
    requests: number;
    successCount: number;
    errorCount: number;
    avgLatencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    lastUsedAt: string | null;
  }>;
  dailyStats: Array<{
    date: string;
    requests: number;
    successCount: number;
    errorCount: number;
    totalTokens: number;
    promptTokens: number;
    completionTokens: number;
  }>;
  recentLogs: AiUsageLogItem[];
  errorLogs: AiUsageLogItem[];
}

export interface AiConfigDashboardResponse {
  providers: AiProviderItem[];
  credentials: AiCredentialItem[];
  models: AiModelItem[];
  routingRules: AiRoutingRuleItem[];
  presets: AiProviderPresetItem[];
  usage: AiUsageAnalyticsData;
  envFallbackConfigured: boolean;
}

export interface TestConnectionResponse {
  ok: boolean;
  status: AiCredentialRuntimeStatus;
  httpStatus?: number;
  latencyMs: number;
  modelId: string;
  message: string;
  availableModels?: string[];
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    available?: boolean;
  };
}

export interface SyncModelsResponse {
  providerId: string;
  discoveredCount: number;
  inserted: number;
  models: AiModelItem[];
}

export interface ExportCredentialsResponse {
  exportedAt: string;
  keys: Array<{
    id: string;
    providerId: string;
    providerCode: string;
    providerName: string;
    priority: number;
    label: string;
    accountId: string | null;
    apiKey: string;
    enabled: boolean;
    createdAt: string;
  }>;
}

export interface PreviewRoutingResponse {
  ok: boolean;
  text: string | null;
  providerId: string;
  providerCode: string;
  providerName: string;
  modelId: string;
  credentialLabel?: string;
  latencyMs: number;
  message?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    available?: boolean;
  };
}

export function getAiConfigDashboard(token: string) {
  return apiRequest<AiConfigDashboardResponse>("/api/v1/staff/ai-config", {
    accessToken: token,
  });
}

export function getAiUsageAnalytics(token: string) {
  return apiRequest<AiUsageAnalyticsData>("/api/v1/staff/ai-config/usage", {
    accessToken: token,
  });
}

export function createAiProvider(
  token: string,
  payload: Record<string, unknown>,
) {
  return apiRequest<AiProviderItem>("/api/v1/staff/ai-config/providers", {
    method: "POST",
    accessToken: token,
    body: JSON.stringify(payload),
  });
}

export function updateAiProvider(
  token: string,
  id: string,
  payload: Record<string, unknown>,
) {
  return apiRequest<AiProviderItem>(
    `/api/v1/staff/ai-config/providers/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function deleteAiProvider(token: string, id: string) {
  return apiRequest<{ deletedId: string }>(
    `/api/v1/staff/ai-config/providers/${encodeURIComponent(id)}`,
    { method: "DELETE", accessToken: token },
  );
}

export function testAiProviderConnection(
  token: string,
  providerId: string,
  payload: Record<string, unknown> = {},
) {
  return apiRequest<TestConnectionResponse>(
    `/api/v1/staff/ai-config/providers/${encodeURIComponent(providerId)}/test`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function syncAiProviderModels(
  token: string,
  providerId: string,
  credentialId?: string,
) {
  return apiRequest<SyncModelsResponse>(
    `/api/v1/staff/ai-config/providers/${encodeURIComponent(providerId)}/models/sync`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(credentialId ? { credentialId } : {}),
    },
  );
}

export function createAiCredential(
  token: string,
  payload: {
    providerId: string;
    label?: string;
    secret: string;
    accountId?: string;
    priority?: number;
    enabled?: boolean;
  },
) {
  return apiRequest<AiCredentialItem>("/api/v1/staff/ai-config/credentials", {
    method: "POST",
    accessToken: token,
    body: JSON.stringify(payload),
  });
}

export function updateAiCredential(
  token: string,
  id: string,
  payload: {
    label?: string;
    secret?: string;
    accountId?: string | null;
    priority?: number;
    enabled?: boolean;
  },
) {
  return apiRequest<AiCredentialItem>(
    `/api/v1/staff/ai-config/credentials/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function deleteAiCredential(token: string, id: string) {
  return apiRequest<{ deletedId: string }>(
    `/api/v1/staff/ai-config/credentials/${encodeURIComponent(id)}`,
    { method: "DELETE", accessToken: token },
  );
}

export function deleteProviderCredentials(token: string, providerId: string) {
  return apiRequest<{ providerId: string; deletedCount: number }>(
    `/api/v1/staff/ai-config/credentials/provider/${encodeURIComponent(providerId)}`,
    { method: "DELETE", accessToken: token },
  );
}

export function reorderAiCredentials(
  token: string,
  providerId: string,
  orderedIds: string[],
) {
  return apiRequest<AiCredentialItem[]>(
    "/api/v1/staff/ai-config/credentials/reorder",
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify({ providerId, orderedIds }),
    },
  );
}

export function testSavedAiCredential(
  token: string,
  credentialId: string,
  payload: { modelId?: string; timeoutMs?: number } = {},
) {
  return apiRequest<TestConnectionResponse>(
    `/api/v1/staff/ai-config/credentials/${encodeURIComponent(credentialId)}/test`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function testInlineAiCredential(
  token: string,
  payload: Record<string, unknown>,
) {
  return apiRequest<TestConnectionResponse>(
    "/api/v1/staff/ai-config/credentials/test-inline",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function exportAiCredentials(token: string) {
  return apiRequest<ExportCredentialsResponse>(
    "/api/v1/staff/ai-config/credentials/export",
    { method: "POST", accessToken: token },
  );
}

export function upsertAiModel(
  token: string,
  payload: Record<string, unknown>,
  id?: string,
) {
  return apiRequest<AiModelItem>(
    id
      ? `/api/v1/staff/ai-config/models/${encodeURIComponent(id)}`
      : "/api/v1/staff/ai-config/models",
    {
      method: id ? "PUT" : "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function deleteAiModel(token: string, id: string) {
  return apiRequest<{ deletedId: string }>(
    `/api/v1/staff/ai-config/models/${encodeURIComponent(id)}`,
    { method: "DELETE", accessToken: token },
  );
}

export function updateAiRoutingRule(
  token: string,
  taskKey: AiTaskKey,
  payload: Record<string, unknown>,
) {
  return apiRequest<AiRoutingRuleItem>(
    `/api/v1/staff/ai-config/routing/${encodeURIComponent(taskKey)}`,
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function previewAiRoutingRule(
  token: string,
  taskKey: AiTaskKey,
  payload: Record<string, unknown> = {},
) {
  return apiRequest<PreviewRoutingResponse>(
    `/api/v1/staff/ai-config/routing/${encodeURIComponent(taskKey)}/preview`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}
