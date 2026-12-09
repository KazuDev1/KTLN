import { apiRequest } from "@/services/api-client";

export const LOCAL_DATABASE_RESET_CONFIRMATION = "RESET LOCAL DATABASE";

export interface SettingsSectionResponse {
  section: string;
  value: Record<string, unknown>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export function getSettingsSection(token: string, section: string) {
  return apiRequest<SettingsSectionResponse>(
    `/api/v1/staff/settings/${encodeURIComponent(section)}`,
    { accessToken: token },
  );
}

export function saveSettingsSection(
  token: string,
  section: string,
  value: Record<string, unknown>,
) {
  return apiRequest<SettingsSectionResponse>(
    `/api/v1/staff/settings/${encodeURIComponent(section)}`,
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify({ value }),
    },
  );
}

export interface ResetLocalDatabaseResponse {
  database: string;
  deletedDocuments: Record<string, number>;
  totalDeleted: number;
}

export function resetLocalDatabase(token: string, confirmation: string) {
  return apiRequest<ResetLocalDatabaseResponse>(
    "/api/v1/staff/settings/reset-local-database",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({ confirmation }),
    },
  );
}

export type AiAssistantKeyRuntimeStatus =
  | "IDLE"
  | "OK"
  | "QUOTA_EXCEEDED"
  | "INVALID"
  | "TIMEOUT"
  | "ERROR";

export interface AiAssistantApiKeyItem {
  id: string;
  label: string;
  maskedKey: string;
  enabled: boolean;
  createdAt: string;
  runtimeStatus: AiAssistantKeyRuntimeStatus;
  lastError: string | null;
  lastUsedAt: string | null;
  cooldownUntil: string | null;
  todayRequests?: number;
  todayTokens?: number;
  totalRequests?: number;
  totalTokens?: number;
}

export interface GeminiTokenUsage {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
}

export interface AiAssistantSettingsValue {
  enabled: boolean;
  model: string;
  timeoutMs: number;
  systemPrompt: string;
  defaultSystemPrompt: string;
  temperature: number;
  maxOutputChars: number;
  maxOutputTokens: number;
  envFallbackConfigured: boolean;
  apiKeys: AiAssistantApiKeyItem[];
}

export interface PreviewAiAssistantPromptPayload {
  model?: string;
  timeoutMs?: number;
  systemPrompt?: string;
  temperature?: number;
  maxOutputChars?: number;
  maxOutputTokens?: number;
}

export interface PreviewAiAssistantPromptResponse {
  ok: boolean;
  text: string | null;
  model: string;
  keyLabel?: string;
  latencyMs: number;
  message: string;
  usage?: GeminiTokenUsage;
}

export function previewAiAssistantPrompt(
  token: string,
  payload: PreviewAiAssistantPromptPayload,
) {
  return apiRequest<PreviewAiAssistantPromptResponse>(
    "/api/v1/staff/settings/ai-assistant/preview",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export interface TestAiAssistantKeyPayload {
  keyId?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

export interface TestAiAssistantKeyResponse {
  ok: boolean;
  status: "OK" | "QUOTA_EXCEEDED" | "INVALID" | "TIMEOUT" | "ERROR";
  latencyMs: number;
  model: string;
  message: string;
  httpStatus?: number;
  availableModels?: string[];
  usage?: GeminiTokenUsage;
}

export function testAiAssistantKey(
  token: string,
  payload: TestAiAssistantKeyPayload,
) {
  return apiRequest<TestAiAssistantKeyResponse>(
    "/api/v1/staff/settings/ai-assistant/test",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export interface ListAiAssistantModelsResponse {
  models: string[];
}

export function listAiAssistantModels(
  token: string,
  payload: Pick<TestAiAssistantKeyPayload, "keyId" | "apiKey">,
) {
  return apiRequest<ListAiAssistantModelsResponse>(
    "/api/v1/staff/settings/ai-assistant/models",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export interface ExportedAiAssistantKeyItem {
  id: string;
  priority: number;
  label: string;
  apiKey: string;
  enabled: boolean;
  createdAt: string;
}

export interface ExportAiAssistantKeysResponse {
  exportedAt: string;
  model: string;
  keys: ExportedAiAssistantKeyItem[];
}

export function exportAiAssistantKeys(token: string) {
  return apiRequest<ExportAiAssistantKeysResponse>(
    "/api/v1/staff/settings/ai-assistant/export",
    {
      method: "POST",
      accessToken: token,
    },
  );
}
