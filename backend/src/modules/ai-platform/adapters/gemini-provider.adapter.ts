import { collectChatStream } from './chat-stream';
import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import {
  DEFAULT_GEMINI_BASE_URL,
  sanitizeAiSecretText,
  type AiAdapterGenerateInput,
  type AiAdapterListModelsInput,
  type AiAdapterTestInput,
  type AiAdapterTestResult,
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

export class AiAdapterRequestException extends Error {
  constructor(public readonly normalizedError: AiNormalizedError) {
    super(normalizedError.message);
  }
}

export function extractGeminiUsageMetadata(
  payload: unknown,
): AiNormalizedUsage {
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

  const hasFields =
    meta &&
    (typeof meta.promptTokenCount === 'number' ||
      typeof meta.candidatesTokenCount === 'number' ||
      typeof meta.totalTokenCount === 'number');

  const promptTokens =
    typeof meta?.promptTokenCount === 'number' &&
    Number.isFinite(meta.promptTokenCount) &&
    meta.promptTokenCount >= 0
      ? Math.round(meta.promptTokenCount)
      : 0;
  const completionTokens =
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

  return {
    promptTokens,
    completionTokens,
    totalTokens: rawTotal > 0 ? rawTotal : promptTokens + completionTokens,
    available: Boolean(hasFields),
  };
}

export function extractGoogleErrorDetail(bodyText: string): string | null {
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
  const normalized = sanitizeAiSecretText(candidate);
  if (!normalized) return null;
  return normalized.length <= 160
    ? normalized
    : `${normalized.slice(0, 157)}...`;
}

@Injectable()
export class GeminiProviderAdapter implements AiProviderAdapter {
  readonly adapterType = 'gemini' as const;
  readonly capabilities: AiModelCapabilities = {
    streaming: true,
    vision: true,
    toolCalling: true,
    structuredOutput: true,
    embeddings: true,
  };

  validateConfig(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): void {
    const baseUrl = this.resolveEffectiveBaseUrl(provider);
    if (!/^https?:\/\//i.test(baseUrl)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'Base URL của Google Gemini phải bắt đầu bằng http:// hoặc https://.',
      });
    }
    if (credential) {
      const key = credential.secret.trim();
      if (key.length < 10 || /\s/.test(key)) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: `API Key "${credential.label}" của Gemini không hợp lệ.`,
        });
      }
    }
  }

  resolveEffectiveBaseUrl(provider: AiProviderRuntime): string {
    return (provider.baseUrl?.trim() || DEFAULT_GEMINI_BASE_URL).replace(
      /\/+$/,
      '',
    );
  }

  resolveQuotaPoolKey(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
  ): string {
    return `gemini:${provider.id}:cred:${credential.id}`;
  }

  private resolveCandidateEndpoints(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
    modelId: string,
    action: 'generateContent' | 'streamGenerateContent',
  ): string[] {
    const baseUrl = this.resolveEffectiveBaseUrl(provider);
    const encodedModel = encodeURIComponent(
      modelId.trim() || provider.defaultModelId,
    );
    const suffix = action === 'streamGenerateContent' ? '?alt=sse' : '';
    const primaryUrl = `${baseUrl}/models/${encodedModel}:${action}${suffix}`;

    const isDefaultStudioUrl = baseUrl === DEFAULT_GEMINI_BASE_URL;
    if (isDefaultStudioUrl && credential.secret.trim().startsWith('AQ.')) {
      return [
        primaryUrl,
        `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:${action}${suffix}`,
      ];
    }
    return [primaryUrl];
  }

  normalizeResponse(raw: unknown, modelId: string): AiNormalizedResponse {
    const payload = (raw ?? {}) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            thought?: boolean;
            functionCall?: { name?: unknown; args?: unknown; id?: unknown };
          }>;
        };
        finishReason?: string;
      }>;
    };
    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((part) => !part?.thought && typeof part?.text === 'string')
      .map((part) => part.text ?? '')
      .join('')
      .trim();

    const toolCalls: AiToolCall[] = [];
    parts.forEach((part, idx) => {
      const fc = part?.functionCall;
      if (!fc || typeof fc.name !== 'string' || !fc.name.trim()) return;
      const args =
        fc.args && typeof fc.args === 'object' && !Array.isArray(fc.args)
          ? (fc.args as Record<string, unknown>)
          : {};
      toolCalls.push({
        id:
          typeof fc.id === 'string' && fc.id.trim()
            ? fc.id.trim()
            : `gemini_fc_${idx}_${fc.name.trim()}`,
        name: fc.name.trim(),
        args,
      });
    });

    return {
      text,
      modelId,
      finishReason: payload.candidates?.[0]?.finishReason,
      usage: extractGeminiUsageMetadata(raw),
      ...(toolCalls.length > 0 ? { toolCalls, rawParts: parts } : {}),
    };
  }

  normalizeError(
    error: unknown,
    httpStatus?: number,
    bodyText?: string,
  ): AiNormalizedError {
    if (httpStatus === undefined) {
      return buildNormalizedExceptionError(error, 'Google Gemini');
    }
    return buildNormalizedHttpError({
      httpStatus,
      detail: extractGoogleErrorDetail(bodyText ?? ''),
      providerLabel: 'Google Gemini',
      bodyText,
      invalidAuthPattern:
        /API_KEY_INVALID|API key not valid|UNAUTHENTICATED|invalid api key/i,
      invalidModelPattern:
        /model.*not found|not supported for generateContent/i,
    });
  }

  private buildBody(input: AiAdapterGenerateInput): Record<string, unknown> {
    const systemParts: string[] = [];
    if (input.systemPrompt?.trim()) {
      systemParts.push(input.systemPrompt.trim());
    }
    const contents: Array<{ role: 'user' | 'model'; parts: unknown[] }> = [];

    const appendTurn = (
      role: 'user' | 'model',
      part: unknown,
      mergeText = false,
    ) => {
      const last = contents[contents.length - 1];
      if (mergeText && last && last.role === role) {
        const lastPart = last.parts[last.parts.length - 1] as
          { text?: string } | undefined;
        const nextPart = part as { text?: string };
        if (
          lastPart &&
          typeof lastPart.text === 'string' &&
          typeof nextPart.text === 'string'
        ) {
          lastPart.text = `${lastPart.text}\n\n${nextPart.text}`;
          return;
        }
      }
      if (last && last.role === role && !mergeText) {
        last.parts.push(part);
        return;
      }
      contents.push({ role, parts: [part] });
    };

    for (const msg of input.messages) {
      if (msg.role === 'system') {
        if (msg.content.trim()) systemParts.push(msg.content.trim());
        continue;
      }
      if (msg.role === 'tool') {
        let parsedResult: unknown = msg.content;
        try {
          parsedResult = JSON.parse(msg.content);
        } catch {
          parsedResult = { text: msg.content };
        }
        appendTurn('user', {
          functionResponse: {
            name: msg.toolName || 'tool',
            response: { result: parsedResult },
          },
        });
        continue;
      }
      if (msg.role === 'assistant') {
        if (Array.isArray(msg.rawParts) && msg.rawParts.length > 0) {
          contents.push({ role: 'model', parts: msg.rawParts });
          continue;
        }
        if (msg.toolCalls && msg.toolCalls.length > 0) {
          const parts: unknown[] = [];
          if (msg.content.trim()) {
            parts.push({ text: msg.content });
          }
          for (const tc of msg.toolCalls) {
            parts.push({ functionCall: { name: tc.name, args: tc.args } });
          }
          contents.push({ role: 'model', parts });
          continue;
        }
        if (msg.content.trim()) {
          appendTurn('model', { text: msg.content }, true);
        }
        continue;
      }
      if (msg.content.trim()) {
        appendTurn('user', { text: msg.content }, true);
      }
    }

    while (contents.length > 0 && contents[0].role !== 'user') {
      contents.shift();
    }

    const generationConfig: Record<string, unknown> = {};
    if (
      typeof input.temperature === 'number' &&
      Number.isFinite(input.temperature)
    ) {
      generationConfig.temperature = input.temperature;
    }
    if (
      typeof input.maxTokens === 'number' &&
      Number.isFinite(input.maxTokens)
    ) {
      generationConfig.maxOutputTokens = Math.round(input.maxTokens);
    }

    return {
      ...(systemParts.length > 0
        ? { systemInstruction: { parts: [{ text: systemParts.join('\n\n') }] } }
        : {}),
      contents,
      ...(input.tools && input.tools.length > 0
        ? {
            tools: [
              {
                functionDeclarations: input.tools.map((tool) => ({
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters,
                })),
              },
            ],
            toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
          }
        : {}),
      generationConfig,
    };
  }

  async generate(input: AiAdapterGenerateInput): Promise<AiNormalizedResponse> {
    if (!input.credential?.secret) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Google Gemini cần ít nhất một API Key hợp lệ.',
      });
    }
    this.validateConfig(input.provider, input.credential);
    const timeoutMs = input.timeoutMs ?? input.provider.timeoutMs ?? 12_000;
    const urls = this.resolveCandidateEndpoints(
      input.provider,
      input.credential,
      input.modelId,
      input.onDelta ? 'streamGenerateContent' : 'generateContent',
    );
    const body = JSON.stringify(this.buildBody(input));

    for (let i = 0; i < urls.length; i += 1) {
      try {
        const response = await fetchWithTimeout(
          urls[i],
          {
            method: 'POST',
            signal: input.signal
              ? AbortSignal.any([input.signal, AbortSignal.timeout(timeoutMs)])
              : undefined,
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': input.credential.secret.trim(),
              ...input.provider.customHeaders,
            },
            body,
          },
          timeoutMs,
        );

        if (
          (response.status === 401 || response.status === 403) &&
          i + 1 < urls.length
        ) {
          continue;
        }

        if (!response.ok) {
          const text = await safeReadText(response);
          throw new AiAdapterRequestException(
            this.normalizeError(null, response.status, text),
          );
        }

        const payload: unknown =
          input.onDelta &&
          response.headers?.get('content-type')?.includes('text/event-stream')
            ? await collectChatStream(response, 'gemini', input.onDelta)
            : typeof response.json === 'function'
              ? await response.json().catch(() => null)
              : null;
        return this.normalizeResponse(payload, input.modelId);
      } catch (error) {
        if (error instanceof AiAdapterRequestException) throw error;
        if (i + 1 < urls.length) continue;
        throw new AiAdapterRequestException(
          buildNormalizedExceptionError(error, 'Google Gemini', timeoutMs),
        );
      }
    }

    throw new AiAdapterRequestException(
      buildNormalizedExceptionError(
        new Error('No reachable Gemini endpoint'),
        'Google Gemini',
        timeoutMs,
      ),
    );
  }

  async *stream(input: AiAdapterGenerateInput): AsyncIterable<AiStreamEvent> {
    if (!input.credential?.secret) {
      yield {
        type: 'error',
        error: {
          category: 'AUTH_ERROR',
          message: 'Google Gemini cần ít nhất một API Key hợp lệ.',
          retryableSameProvider: false,
          fallbackAllowed: true,
          invalidateCredential: false,
          rateLimited: false,
        },
      };
      return;
    }

    const timeoutMs = input.timeoutMs ?? input.provider.timeoutMs ?? 15_000;
    const urls = this.resolveCandidateEndpoints(
      input.provider,
      input.credential,
      input.modelId,
      'streamGenerateContent',
    );
    const body = JSON.stringify(this.buildBody(input));

    for (let i = 0; i < urls.length; i += 1) {
      try {
        const response = await fetchWithTimeout(
          urls[i],
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': input.credential.secret.trim(),
              ...input.provider.customHeaders,
            },
            body,
          },
          timeoutMs,
        );
        if (
          (response.status === 401 || response.status === 403) &&
          i + 1 < urls.length
        ) {
          continue;
        }
        if (!response.ok) {
          const text = await safeReadText(response);
          yield {
            type: 'error',
            error: this.normalizeError(null, response.status, text),
          };
          return;
        }

        let lastUsage: AiNormalizedUsage | undefined;
        for await (const data of readSseDataPayloads(response)) {
          try {
            const chunk = JSON.parse(data) as unknown;
            const parsed = this.normalizeResponse(chunk, input.modelId);
            if (parsed.text) yield { type: 'delta', delta: parsed.text };
            if (parsed.usage.available) lastUsage = parsed.usage;
          } catch {
            // Skip malformed SSE line
          }
        }
        yield { type: 'done', usage: lastUsage };
        return;
      } catch (error) {
        if (i + 1 < urls.length) continue;
        yield {
          type: 'error',
          error: buildNormalizedExceptionError(
            error,
            'Google Gemini',
            timeoutMs,
          ),
        };
      }
    }
  }

  async listModels(
    input: AiAdapterListModelsInput,
  ): Promise<AiDiscoveredModel[]> {
    if (!input.credential?.secret) return [];
    const baseUrl = this.resolveEffectiveBaseUrl(input.provider);
    const timeoutMs =
      input.timeoutMs ?? Math.min(input.provider.timeoutMs, 10_000);
    try {
      const response = await fetchWithTimeout(
        `${baseUrl}/models?pageSize=100`,
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': input.credential.secret.trim(),
            ...input.provider.customHeaders,
          },
        },
        timeoutMs,
      );
      if (!response.ok) return [];
      const payload = (await response.json()) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          inputTokenLimit?: number;
          outputTokenLimit?: number;
          supportedGenerationMethods?: string[];
        }>;
      };
      const excludedPattern =
        /(imagen|veo|tts|audio|robotics|computer-use|image-preview|deep-research|omni|2\.0|1\.5)/i;

      const discovered: AiDiscoveredModel[] = [];
      for (const item of payload.models ?? []) {
        if (typeof item.name !== 'string' || !item.name.includes('gemini')) {
          continue;
        }
        const modelId = item.name.replace(/^models\//, '');
        if (excludedPattern.test(modelId)) continue;
        const methods = item.supportedGenerationMethods ?? [];
        const isEmbedding =
          methods.includes('embedContent') &&
          !methods.includes('generateContent');
        discovered.push({
          modelId,
          name: item.displayName?.trim() || modelId,
          modelType: isEmbedding
            ? 'embedding'
            : /thinking|pro|3\.8/i.test(modelId)
              ? 'reasoning'
              : 'chat',
          contextWindow: Number(item.inputTokenLimit) || 1_048_576,
          maxOutputTokens: Number(item.outputTokenLimit) || 8_192,
          capabilities: {
            streaming: !isEmbedding,
            vision: !isEmbedding,
            toolCalling: !isEmbedding,
            structuredOutput: !isEmbedding,
            embeddings: isEmbedding,
          },
        });
      }
      return discovered;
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
      const result = await this.generate({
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
        usage: result.usage,
        message: `Kết nối ${input.provider.name} (${modelId}) thành công trong ${latencyMs}ms${result.usage.totalTokens > 0 ? ` (${result.usage.totalTokens} token)` : ''}.`,
      };
    } catch (error) {
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const norm =
        error instanceof AiAdapterRequestException
          ? error.normalizedError
          : this.normalizeError(error);

      let availableModels: string[] | undefined;
      let message = norm.message;
      if (norm.httpStatus === 404 && input.credential) {
        const synced = await this.listModels({
          provider: input.provider,
          credential: input.credential,
          timeoutMs: 6_000,
        });
        availableModels = synced.map((m) => m.modelId).slice(0, 5);
        if (availableModels.length > 0) {
          message = `Model "${modelId}" không khả dụng (HTTP 404). Hãy chọn model hỗ trợ: ${availableModels.join(', ')}.`;
        }
      }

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
        availableModels,
        message,
      };
    }
  }
}
