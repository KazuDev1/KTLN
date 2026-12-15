import { collectChatStream } from './chat-stream';
import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import {
  sanitizeAiSecretText,
  type AiAdapterGenerateInput,
  type AiAdapterListModelsInput,
  type AiAdapterTestInput,
  type AiAdapterTestResult,
  type AiAdapterType,
  type AiCredentialRuntime,
  type AiDiscoveredModel,
  type AiModelCapabilities,
  type AiNormalizedError,
  type AiNormalizedResponse,
  type AiNormalizedUsage,
  type AiProviderAdapter,
  type AiProviderRuntime,
  type AiStreamEvent,
  type AiToolCall,
} from '../ai-platform.types';
import {
  buildNormalizedExceptionError,
  buildNormalizedHttpError,
  fetchWithTimeout,
  readSseDataPayloads,
  safeReadText,
} from './adapter-http.util';
import { AiAdapterRequestException } from './gemini-provider.adapter';

const UNSAFE_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
]);

export function extractOpenAiErrorDetail(bodyText: string): string | null {
  if (!bodyText.trim()) return null;
  let candidate = '';
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: unknown };
      errors?: Array<{ message?: unknown }>;
      message?: unknown;
    };
    if (typeof parsed?.error?.message === 'string') {
      candidate = parsed.error.message;
    } else if (
      Array.isArray(parsed?.errors) &&
      typeof parsed.errors[0]?.message === 'string'
    ) {
      candidate = parsed.errors[0].message;
    } else if (typeof parsed?.message === 'string') {
      candidate = parsed.message;
    }
  } catch {
    candidate = bodyText;
  }
  const normalized = sanitizeAiSecretText(candidate);
  if (!normalized) return null;
  return normalized.length <= 160
    ? normalized
    : `${normalized.slice(0, 157)}...`;
}

export function extractOpenAiUsageMetadata(raw: unknown): AiNormalizedUsage {
  const unwrapped =
    raw &&
    typeof raw === 'object' &&
    'result' in raw &&
    (raw as { result?: unknown }).result
      ? raw.result
      : raw;
  const usage =
    unwrapped && typeof unwrapped === 'object'
      ? (
          unwrapped as {
            usage?: {
              prompt_tokens?: unknown;
              completion_tokens?: unknown;
              total_tokens?: unknown;
            };
          }
        ).usage
      : undefined;

  const hasFields =
    usage &&
    (typeof usage.prompt_tokens === 'number' ||
      typeof usage.completion_tokens === 'number' ||
      typeof usage.total_tokens === 'number');

  const promptTokens =
    typeof usage?.prompt_tokens === 'number' &&
    Number.isFinite(usage.prompt_tokens) &&
    usage.prompt_tokens >= 0
      ? Math.round(usage.prompt_tokens)
      : 0;
  const completionTokens =
    typeof usage?.completion_tokens === 'number' &&
    Number.isFinite(usage.completion_tokens) &&
    usage.completion_tokens >= 0
      ? Math.round(usage.completion_tokens)
      : 0;
  const rawTotal =
    typeof usage?.total_tokens === 'number' &&
    Number.isFinite(usage.total_tokens) &&
    usage.total_tokens >= 0
      ? Math.round(usage.total_tokens)
      : 0;

  return {
    promptTokens,
    completionTokens,
    totalTokens: rawTotal > 0 ? rawTotal : promptTokens + completionTokens,
    available: Boolean(hasFields),
  };
}

@Injectable()
export class OpenAiCompatibleProviderAdapter implements AiProviderAdapter {
  readonly adapterType: AiAdapterType = 'openai_compatible';
  readonly capabilities: AiModelCapabilities = {
    streaming: true,
    vision: false,
    toolCalling: true,
    structuredOutput: true,
    embeddings: true,
  };

  validateConfig(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): void {
    const baseUrl = this.resolveEffectiveBaseUrl(provider, credential);
    if (!/^https?:\/\//i.test(baseUrl)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `Base URL của "${provider.name}" phải bắt đầu bằng http:// hoặc https://.`,
      });
    }
    if (provider.authType !== 'none' && credential) {
      const secret = credential.secret.trim();
      if (secret.length < 4 || /\s/.test(secret)) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: `Credential "${credential.label}" của "${provider.name}" không hợp lệ.`,
        });
      }
    }
  }

  resolveEffectiveBaseUrl(
    provider: AiProviderRuntime,
    _credential?: AiCredentialRuntime,
  ): string {
    return provider.baseUrl.trim().replace(/\/+$/, '');
  }

  resolveQuotaPoolKey(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
  ): string {
    return `${provider.adapterType}:${provider.id}:cred:${credential.id}`;
  }

  buildHeaders(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    for (const [rawKey, rawVal] of Object.entries(
      provider.customHeaders ?? {},
    )) {
      const cleanKey = rawKey.trim();
      if (!cleanKey || UNSAFE_HEADERS.has(cleanKey.toLowerCase())) continue;
      if (typeof rawVal === 'string' && rawVal.trim()) {
        headers[cleanKey] = rawVal.trim();
      }
    }

    const secret = credential?.secret?.trim() ?? '';
    if (provider.authType !== 'none' && secret) {
      if (provider.authType === 'bearer') {
        headers.Authorization = `Bearer ${secret}`;
      } else if (provider.authType === 'api_key') {
        const headerName =
          provider.providerConfig?.authHeaderName?.trim() || 'x-api-key';
        headers[headerName] = secret;
      } else if (provider.authType === 'custom_header') {
        const headerName =
          provider.providerConfig?.authHeaderName?.trim() || 'Authorization';
        const prefix = provider.providerConfig?.authPrefix?.trim();
        headers[headerName] = prefix ? `${prefix} ${secret}` : secret;
      }
    }

    return headers;
  }

  normalizeResponse(raw: unknown, modelId: string): AiNormalizedResponse {
    const unwrapped =
      raw &&
      typeof raw === 'object' &&
      'result' in raw &&
      (raw as { result?: unknown }).result
        ? raw.result
        : raw;

    const payload = (unwrapped ?? {}) as {
      model?: string;
      choices?: Array<{
        finish_reason?: string;
        message?: {
          content?: string | Array<{ type?: string; text?: string }> | null;
          tool_calls?: Array<{
            id?: unknown;
            type?: unknown;
            function?: { name?: unknown; arguments?: unknown };
          }>;
        };
      }>;
      response?: string;
    };

    const message = payload.choices?.[0]?.message;
    const rawContent = message?.content;
    let text = '';
    if (typeof rawContent === 'string') {
      text = rawContent;
    } else if (Array.isArray(rawContent)) {
      text = rawContent
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('');
    } else if (typeof payload.response === 'string') {
      text = payload.response;
    }

    const toolCalls: AiToolCall[] = [];
    if (Array.isArray(message?.tool_calls)) {
      message.tool_calls.forEach((tc, idx) => {
        const fnName = tc?.function?.name;
        if (typeof fnName !== 'string' || !fnName.trim()) return;
        let args: Record<string, unknown> = {};
        const rawArgs = tc.function?.arguments;
        if (typeof rawArgs === 'string' && rawArgs.trim()) {
          try {
            const parsed = JSON.parse(rawArgs);
            if (
              parsed &&
              typeof parsed === 'object' &&
              !Array.isArray(parsed)
            ) {
              args = parsed as Record<string, unknown>;
            }
          } catch {
            args = {};
          }
        } else if (
          rawArgs &&
          typeof rawArgs === 'object' &&
          !Array.isArray(rawArgs)
        ) {
          args = rawArgs as Record<string, unknown>;
        }
        toolCalls.push({
          id:
            typeof tc.id === 'string' && tc.id.trim()
              ? tc.id.trim()
              : `call_${idx}_${fnName.trim()}`,
          name: fnName.trim(),
          args,
        });
      });
    }

    return {
      text: text.trim(),
      modelId: payload.model?.trim() || modelId,
      finishReason: payload.choices?.[0]?.finish_reason,
      usage: extractOpenAiUsageMetadata(raw),
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
    };
  }

  normalizeError(
    error: unknown,
    httpStatus?: number,
    bodyText?: string,
    providerLabel = 'OpenAI-Compatible Provider',
  ): AiNormalizedError {
    if (httpStatus === undefined) {
      return buildNormalizedExceptionError(error, providerLabel);
    }
    return buildNormalizedHttpError({
      httpStatus,
      detail: extractOpenAiErrorDetail(bodyText ?? ''),
      providerLabel,
      bodyText,
      invalidAuthPattern:
        /invalid.*api.?key|incorrect.*api.?key|authentication|unauthorized/i,
      invalidModelPattern:
        /model.*not.*found|no such model|does not exist|invalid model/i,
    });
  }

  protected buildChatPayload(
    input: AiAdapterGenerateInput,
    stream: boolean,
  ): Record<string, unknown> {
    const messages: Array<Record<string, unknown>> = [];
    if (input.systemPrompt?.trim()) {
      messages.push({ role: 'system', content: input.systemPrompt.trim() });
    }
    for (const msg of input.messages) {
      if (msg.role === 'tool') {
        messages.push({
          role: 'tool',
          tool_call_id: msg.toolCallId || msg.toolName || 'call_0',
          content: msg.content,
        });
        continue;
      }
      if (
        msg.role === 'assistant' &&
        msg.toolCalls &&
        msg.toolCalls.length > 0
      ) {
        messages.push({
          role: 'assistant',
          content: msg.content.trim() ? msg.content : null,
          tool_calls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.args ?? {}),
            },
          })),
        });
        continue;
      }
      if (!msg.content.trim()) continue;
      messages.push({ role: msg.role, content: msg.content });
    }

    return {
      model: input.modelId,
      messages,
      ...(input.tools && input.tools.length > 0
        ? {
            tools: input.tools.map((tool) => ({
              type: 'function',
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              },
            })),
            tool_choice: 'auto',
          }
        : {}),
      ...(typeof input.temperature === 'number' &&
      Number.isFinite(input.temperature)
        ? { temperature: input.temperature }
        : {}),
      ...(typeof input.maxTokens === 'number' &&
      Number.isFinite(input.maxTokens)
        ? { max_tokens: Math.round(input.maxTokens) }
        : {}),
      stream,
    };
  }

  async generateWithResolvedEndpoint(
    input: AiAdapterGenerateInput,
    resolvedBaseUrl: string,
    providerLabel: string,
  ): Promise<AiNormalizedResponse> {
    const timeoutMs = input.timeoutMs ?? input.provider.timeoutMs ?? 12_000;
    const url = `${resolvedBaseUrl.replace(/\/+$/, '')}/chat/completions`;
    const body = JSON.stringify(
      this.buildChatPayload(input, Boolean(input.onDelta)),
    );

    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          signal: input.signal
            ? AbortSignal.any([input.signal, AbortSignal.timeout(timeoutMs)])
            : undefined,
          headers: this.buildHeaders(input.provider, input.credential),
          body,
        },
        timeoutMs,
      );

      if (!response.ok) {
        const text = await safeReadText(response);
        throw new AiAdapterRequestException(
          this.normalizeError(null, response.status, text, providerLabel),
        );
      }

      const payload =
        input.onDelta &&
        response.headers?.get('content-type')?.includes('text/event-stream')
          ? await collectChatStream(response, 'openai', input.onDelta)
          : typeof response.json === 'function'
            ? await response.json().catch(() => null)
            : null;
      return this.normalizeResponse(payload, input.modelId);
    } catch (error) {
      if (error instanceof AiAdapterRequestException) throw error;
      throw new AiAdapterRequestException(
        buildNormalizedExceptionError(error, providerLabel, timeoutMs),
      );
    }
  }

  async generate(input: AiAdapterGenerateInput): Promise<AiNormalizedResponse> {
    this.validateConfig(input.provider, input.credential);
    const baseUrl = this.resolveEffectiveBaseUrl(input.provider);
    return this.generateWithResolvedEndpoint(
      input,
      baseUrl,
      input.provider.name,
    );
  }

  async *streamWithResolvedEndpoint(
    input: AiAdapterGenerateInput,
    resolvedBaseUrl: string,
    providerLabel: string,
  ): AsyncIterable<AiStreamEvent> {
    const timeoutMs = input.timeoutMs ?? input.provider.timeoutMs ?? 15_000;
    const url = `${resolvedBaseUrl.replace(/\/+$/, '')}/chat/completions`;
    const body = JSON.stringify(this.buildChatPayload(input, true));

    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: this.buildHeaders(input.provider, input.credential),
          body,
        },
        timeoutMs,
      );
      if (!response.ok) {
        const text = await safeReadText(response);
        yield {
          type: 'error',
          error: this.normalizeError(
            null,
            response.status,
            text,
            providerLabel,
          ),
        };
        return;
      }

      let lastUsage: AiNormalizedUsage | undefined;
      for await (const data of readSseDataPayloads(response)) {
        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: unknown;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            yield { type: 'delta', delta };
          }
          if (parsed.usage) {
            const usage = extractOpenAiUsageMetadata(parsed);
            if (usage.available) lastUsage = usage;
          }
        } catch {
          // Ignore invalid chunk
        }
      }
      yield { type: 'done', usage: lastUsage };
    } catch (error) {
      yield {
        type: 'error',
        error: buildNormalizedExceptionError(error, providerLabel, timeoutMs),
      };
    }
  }

  async *stream(input: AiAdapterGenerateInput): AsyncIterable<AiStreamEvent> {
    this.validateConfig(input.provider, input.credential);
    yield* this.streamWithResolvedEndpoint(
      input,
      this.resolveEffectiveBaseUrl(input.provider),
      input.provider.name,
    );
  }

  async listModels(
    input: AiAdapterListModelsInput,
  ): Promise<AiDiscoveredModel[]> {
    const baseUrl = this.resolveEffectiveBaseUrl(input.provider);
    if (!/^https?:\/\//i.test(baseUrl)) return [];
    const timeoutMs =
      input.timeoutMs ?? Math.min(input.provider.timeoutMs, 10_000);
    try {
      const response = await fetchWithTimeout(
        `${baseUrl}/models`,
        {
          method: 'GET',
          headers: this.buildHeaders(input.provider, input.credential),
        },
        timeoutMs,
      );
      if (!response.ok) return [];
      const payload = (await response.json()) as {
        data?: Array<{ id?: string; name?: string; context_length?: number }>;
        models?: Array<{ id?: string; name?: string }>;
      };
      const items: Array<{
        id?: string;
        name?: string;
        context_length?: number;
      }> = payload.data ?? payload.models ?? [];
      return items
        .filter((item) => typeof (item.id ?? item.name) === 'string')
        .map((item) => {
          const modelId = String(item.id ?? item.name).trim();
          const isEmbed = /embed/i.test(modelId);
          return {
            modelId,
            name: String(item.name || modelId),
            modelType: isEmbed
              ? 'embedding'
              : /reason|r1|o1|o3|gpt-oss/i.test(modelId)
                ? 'reasoning'
                : 'chat',
            contextWindow: Number(item.context_length) || 128_000,
            maxOutputTokens: 4_096,
            capabilities: {
              streaming: !isEmbed,
              vision: /vision|gpt-4o|vl|pixtral/i.test(modelId),
              toolCalling: !isEmbed,
              structuredOutput: !isEmbed,
              embeddings: isEmbed,
            },
          };
        });
    } catch {
      return [];
    }
  }

  async testConnection(
    input: AiAdapterTestInput,
  ): Promise<AiAdapterTestResult> {
    const modelId = input.modelId?.trim() || input.provider.defaultModelId;
    const startedAt = Date.now();
    try {
      this.validateConfig(input.provider, input.credential);
      const res = await this.generate({
        provider: input.provider,
        credential: input.credential,
        modelId,
        messages: [{ role: 'user', content: 'Trả lời đúng 1 từ: OK' }],
        temperature: 0,
        maxTokens: 32,
        timeoutMs:
          input.timeoutMs ?? Math.min(input.provider.timeoutMs, 10_000),
      });
      const latencyMs = Math.max(1, Date.now() - startedAt);
      return {
        ok: true,
        status: 'OK',
        httpStatus: 200,
        latencyMs,
        modelId,
        usage: res.usage,
        message: `Kết nối ${input.provider.name} (${modelId}) thành công trong ${latencyMs}ms${res.usage.totalTokens > 0 ? ` (${res.usage.totalTokens} token)` : ''}.`,
      };
    } catch (error) {
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const norm =
        error instanceof AiAdapterRequestException
          ? error.normalizedError
          : error instanceof AppException
            ? {
                category: 'INVALID_REQUEST' as const,
                message: error.message,
                retryableSameProvider: false,
                fallbackAllowed: true,
                invalidateCredential: false,
                rateLimited: false,
              }
            : this.normalizeError(
                error,
                undefined,
                undefined,
                input.provider.name,
              );

      const status =
        norm.category === 'RATE_LIMIT'
          ? 'QUOTA_EXCEEDED'
          : norm.category === 'AUTH_ERROR'
            ? 'INVALID'
            : norm.category === 'TIMEOUT'
              ? 'TIMEOUT'
              : 'ERROR';

      return {
        ok: false,
        status,
        httpStatus: norm.httpStatus,
        latencyMs,
        modelId,
        message: norm.message,
      };
    }
  }
}
