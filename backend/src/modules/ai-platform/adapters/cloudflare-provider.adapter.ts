import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import {
  CLOUDFLARE_BASE_URL_TEMPLATE,
  type AiAdapterGenerateInput,
  type AiAdapterListModelsInput,
  type AiAdapterTestInput,
  type AiAdapterTestResult,
  type AiCredentialRuntime,
  type AiDiscoveredModel,
  type AiModelCapabilities,
  type AiNormalizedError,
  type AiNormalizedResponse,
  type AiProviderAdapter,
  type AiProviderRuntime,
  type AiStreamEvent,
} from '../ai-platform.types';
import { fetchWithTimeout } from './adapter-http.util';
import { AiAdapterRequestException } from './gemini-provider.adapter';
import { OpenAiCompatibleProviderAdapter } from './openai-compatible-provider.adapter';

const ACCOUNT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

export function buildCloudflareBaseUrl(accountId: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${accountId.trim()}/ai/v1`;
}

@Injectable()
export class CloudflareProviderAdapter implements AiProviderAdapter {
  readonly adapterType = 'cloudflare' as const;
  readonly capabilities: AiModelCapabilities = {
    streaming: true,
    vision: false,
    toolCalling: true,
    structuredOutput: true,
    embeddings: true,
  };

  constructor(private readonly openAiCompat: OpenAiCompatibleProviderAdapter) {}

  resolveAccountId(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): string {
    return (
      credential?.accountId?.trim() ||
      provider.providerConfig?.accountId?.trim() ||
      ''
    );
  }

  validateConfig(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): void {
    const accountId = this.resolveAccountId(provider, credential);
    if (!accountId || !ACCOUNT_ID_PATTERN.test(accountId)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'Cloudflare Workers AI yêu cầu Account ID hợp lệ (8-64 ký tự chữ, số hoặc gạch ngang/dưới).',
      });
    }
    if (credential) {
      const token = credential.secret.trim();
      if (token.length < 10 || /\s/.test(token)) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: `API Token "${credential.label}" của Cloudflare không hợp lệ.`,
        });
      }
    }
  }

  resolveEffectiveBaseUrl(
    provider: AiProviderRuntime,
    credential?: AiCredentialRuntime,
  ): string {
    const accountId = this.resolveAccountId(provider, credential);
    const configured = provider.baseUrl?.trim();
    if (configured && configured.includes('{account_id}')) {
      return accountId
        ? configured.replace('{account_id}', accountId).replace(/\/+$/, '')
        : CLOUDFLARE_BASE_URL_TEMPLATE;
    }
    if (accountId) {
      if (
        !configured ||
        configured === CLOUDFLARE_BASE_URL_TEMPLATE ||
        /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[^/]+\/ai\/v1\/?$/i.test(
          configured,
        )
      ) {
        return buildCloudflareBaseUrl(accountId);
      }
      return configured.replace(/\/+$/, '');
    }
    return configured || CLOUDFLARE_BASE_URL_TEMPLATE;
  }

  /**
   * Cloudflare Workers AI shares rate limits/quotas at the Account ID boundary,
   * so all API Tokens belonging to the same Account ID share one cooldown pool.
   */
  resolveQuotaPoolKey(
    provider: AiProviderRuntime,
    credential: AiCredentialRuntime,
  ): string {
    const accountId = this.resolveAccountId(provider, credential);
    return accountId
      ? `cloudflare:account:${accountId}`
      : `cloudflare:${provider.id}:cred:${credential.id}`;
  }

  normalizeResponse(raw: unknown, modelId: string): AiNormalizedResponse {
    return this.openAiCompat.normalizeResponse(raw, modelId);
  }

  normalizeError(
    error: unknown,
    httpStatus?: number,
    bodyText?: string,
  ): AiNormalizedError {
    return this.openAiCompat.normalizeError(
      error,
      httpStatus,
      bodyText,
      'Cloudflare Workers AI',
    );
  }

  async generate(input: AiAdapterGenerateInput): Promise<AiNormalizedResponse> {
    this.validateConfig(input.provider, input.credential);
    if (!input.credential?.secret) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Cloudflare Workers AI cần API Token hợp lệ.',
      });
    }
    const baseUrl = this.resolveEffectiveBaseUrl(
      input.provider,
      input.credential,
    );
    return this.openAiCompat.generateWithResolvedEndpoint(
      {
        ...input,
        provider: { ...input.provider, authType: 'bearer' },
      },
      baseUrl,
      'Cloudflare Workers AI',
    );
  }

  async *stream(input: AiAdapterGenerateInput): AsyncIterable<AiStreamEvent> {
    this.validateConfig(input.provider, input.credential);
    const baseUrl = this.resolveEffectiveBaseUrl(
      input.provider,
      input.credential,
    );
    yield* this.openAiCompat.streamWithResolvedEndpoint(
      {
        ...input,
        provider: { ...input.provider, authType: 'bearer' },
      },
      baseUrl,
      'Cloudflare Workers AI',
    );
  }

  async listModels(
    input: AiAdapterListModelsInput,
  ): Promise<AiDiscoveredModel[]> {
    const accountId = this.resolveAccountId(input.provider, input.credential);
    const token = input.credential?.secret?.trim();
    if (!accountId || !token) return [];
    const timeoutMs =
      input.timeoutMs ?? Math.min(input.provider.timeoutMs, 10_000);

    try {
      const response = await fetchWithTimeout(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search?per_page=100&hide_experimental=true&include_deprecated=false`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        },
        timeoutMs,
      );
      if (!response.ok) return [];

      const payload = (await response.json()) as {
        success?: boolean;
        result?: Array<{
          id?: string;
          name?: string;
          task?: { id?: string; name?: string };
          properties?: Array<{ property_id?: string; value?: unknown }>;
        }>;
      };

      const rows = Array.isArray(payload.result) ? payload.result : [];
      const models: AiDiscoveredModel[] = [];

      for (const row of rows) {
        const modelId = String(row.id || row.name || '').trim();
        if (!modelId) continue;
        const taskName = String(
          row.task?.name || row.task?.id || '',
        ).toLowerCase();
        const isEmbedding = taskName.includes('embedding');
        const isTextGen =
          !taskName ||
          taskName.includes('text generation') ||
          taskName.includes('text-generation') ||
          taskName.includes('chat');
        if (!isTextGen && !isEmbedding) continue;

        const propMap = new Map(
          (row.properties ?? [])
            .filter((p) => typeof p?.property_id === 'string')
            .map((p) => [String(p.property_id).toLowerCase(), p.value]),
        );
        const contextWindow = Number(propMap.get('context_window')) || 128_000;
        const maxOutput = Number(propMap.get('max_total_tokens')) || 4_096;
        const hasTools =
          Boolean(propMap.get('function_calling')) ||
          /gpt-oss|llama-3\.|llama-4|qwen|mistral|deepseek/i.test(modelId);

        models.push({
          modelId,
          name: row.name?.trim() || modelId,
          modelType: isEmbedding
            ? 'embedding'
            : /gpt-oss|r1|reasoning|qwq/i.test(modelId)
              ? 'reasoning'
              : 'chat',
          contextWindow,
          maxOutputTokens: Math.min(32_768, Math.max(512, maxOutput)),
          capabilities: {
            streaming: !isEmbedding,
            vision: /vision|llama-3\.2-.*-vision|llava/i.test(modelId),
            toolCalling: !isEmbedding && hasTools,
            structuredOutput: !isEmbedding,
            embeddings: isEmbedding,
          },
        });
      }

      return models;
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
      const accountId = this.resolveAccountId(input.provider, input.credential);
      return {
        ok: true,
        status: 'OK',
        httpStatus: 200,
        latencyMs,
        modelId,
        usage: res.usage,
        message: `Kết nối Cloudflare Workers AI (${modelId} · Account ${accountId.slice(0, 6)}...) thành công trong ${latencyMs}ms${res.usage.totalTokens > 0 ? ` (${res.usage.totalTokens} token)` : ''}.`,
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
            : this.normalizeError(error);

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
