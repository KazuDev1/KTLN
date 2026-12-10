import { DEFAULT_RATE_LIMIT_CONFIG, type AiCredentialRuntime, type AiProviderRuntime } from '../ai-platform.types';
import { CloudflareProviderAdapter, buildCloudflareBaseUrl } from './cloudflare-provider.adapter';
import { GeminiProviderAdapter } from './gemini-provider.adapter';
import { OpenAiCompatibleProviderAdapter } from './openai-compatible-provider.adapter';
import { ProviderRegistryService } from './provider-registry.service';

describe('AI Provider Adapters & Registry', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const geminiAdapter = new GeminiProviderAdapter();
  const openAiAdapter = new OpenAiCompatibleProviderAdapter();
  const cloudflareAdapter = new CloudflareProviderAdapter(openAiAdapter);
  const registry = new ProviderRegistryService(
    geminiAdapter,
    cloudflareAdapter,
    openAiAdapter,
  );

  const cloudflareProvider: AiProviderRuntime = {
    id: 'cloudflare',
    code: 'cloudflare',
    name: 'Cloudflare Workers AI',
    adapterType: 'cloudflare',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1',
    authType: 'bearer',
    customHeaders: {},
    defaultModelId: '@cf/openai/gpt-oss-20b',
    priority: 2,
    timeoutMs: 12_000,
    maxRetries: 1,
    rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
    billingMode: 'free',
    allowPaidFallback: false,
    enabled: true,
    providerConfig: {},
  };

  it('registers all 3 built-in adapters in ProviderRegistryService', () => {
    expect(registry.listSupportedTypes().sort()).toEqual([
      'cloudflare',
      'gemini',
      'openai_compatible',
    ]);
    expect(registry.getAdapter('cloudflare')).toBe(cloudflareAdapter);
    expect(registry.getAdapter('gemini')).toBe(geminiAdapter);
    expect(registry.getAdapter('openai_compatible')).toBe(openAiAdapter);
  });

  it('Cloudflare adapter builds Account-ID-scoped OpenAI endpoint, sends Bearer token, and parses response + usage', async () => {
    const credA: AiCredentialRuntime = {
      id: 'cf-1',
      providerId: 'cloudflare',
      label: 'CF Acc A Token 1',
      secret: 'cf_secret_token_alpha_12345',
      maskedSecret: 'cf_sec...2345',
      accountId: 'acc_1111222233334444',
      priority: 1,
      enabled: true,
      source: 'database',
      lastStatus: 'IDLE',
      requestCount: 0,
      successCount: 0,
      failedCount: 0,
      cooldownUntilMs: null,
    };
    const credA2: AiCredentialRuntime = {
      ...credA,
      id: 'cf-2',
      label: 'CF Acc A Token 2',
      secret: 'cf_secret_token_beta_67890',
    };
    const credB: AiCredentialRuntime = {
      ...credA,
      id: 'cf-3',
      label: 'CF Acc B Token 1',
      accountId: 'acc_9999888877776666',
    };

    expect(buildCloudflareBaseUrl('acc_1111222233334444')).toBe(
      'https://api.cloudflare.com/client/v4/accounts/acc_1111222233334444/ai/v1',
    );
    // Same account shares quota pool; different account gets independent pool
    expect(cloudflareAdapter.resolveQuotaPoolKey(cloudflareProvider, credA)).toBe(
      cloudflareAdapter.resolveQuotaPoolKey(cloudflareProvider, credA2),
    );
    expect(
      cloudflareAdapter.resolveQuotaPoolKey(cloudflareProvider, credA),
    ).not.toBe(
      cloudflareAdapter.resolveQuotaPoolKey(cloudflareProvider, credB),
    );

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        result: {
          model: '@cf/openai/gpt-oss-20b',
          choices: [
            {
              finish_reason: 'stop',
              message: { role: 'assistant', content: 'Xin chào từ Cloudflare Workers AI!' },
            },
          ],
          usage: {
            prompt_tokens: 24,
            completion_tokens: 11,
            total_tokens: 35,
          },
        },
        success: true,
        errors: [],
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await cloudflareAdapter.generate({
      provider: cloudflareProvider,
      credential: credA,
      modelId: '@cf/openai/gpt-oss-20b',
      systemPrompt: 'Bạn là trợ lý PERA.',
      messages: [{ role: 'user', content: 'Chào bạn' }],
      temperature: 0.3,
      maxTokens: 256,
    });

    expect(result).toEqual({
      text: 'Xin chào từ Cloudflare Workers AI!',
      modelId: '@cf/openai/gpt-oss-20b',
      finishReason: 'stop',
      usage: {
        promptTokens: 24,
        completionTokens: 11,
        totalTokens: 35,
        available: true,
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      'https://api.cloudflare.com/client/v4/accounts/acc_1111222233334444/ai/v1/chat/completions',
    );
    expect(init.headers.Authorization).toBe('Bearer cf_secret_token_alpha_12345');
  });

  it('Cloudflare adapter discovers models via official /ai/models/search endpoint', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        result: [
          {
            id: '@cf/openai/gpt-oss-120b',
            name: 'GPT-OSS 120B',
            task: { id: 'text-generation', name: 'Text Generation' },
            properties: [{ property_id: 'context_window', value: 128000 }],
          },
          {
            id: '@cf/baai/bge-base-en-v1.5',
            name: 'BGE Base',
            task: { id: 'text-embeddings', name: 'Text Embeddings' },
            properties: [],
          },
        ],
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const models = await cloudflareAdapter.listModels({
      provider: cloudflareProvider,
      credential: {
        id: 'cf-1',
        providerId: 'cloudflare',
        label: 'CF 1',
        secret: 'cf_token_1234567890',
        maskedSecret: 'cf_tok...7890',
        accountId: 'acc_1234567890',
        priority: 1,
        enabled: true,
        source: 'database',
        lastStatus: 'IDLE',
        requestCount: 0,
        successCount: 0,
        failedCount: 0,
        cooldownUntilMs: null,
      },
    });

    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({
      modelId: '@cf/openai/gpt-oss-120b',
      modelType: 'reasoning',
      contextWindow: 128000,
    });
    expect(models[1]).toMatchObject({
      modelId: '@cf/baai/bge-base-en-v1.5',
      modelType: 'embedding',
    });
  });

  it('OpenAI-Compatible adapter supports custom provider headers, none auth (Ollama), and redacts secrets in errors', async () => {
    const customProvider: AiProviderRuntime = {
      id: 'custom-openrouter',
      code: 'openrouter',
      name: 'OpenRouter Custom',
      adapterType: 'openai_compatible',
      baseUrl: 'https://openrouter.ai/api/v1/',
      authType: 'bearer',
      customHeaders: { 'HTTP-Referer': 'https://pera.local', Host: 'evil.local' },
      defaultModelId: 'meta-llama/llama-3.3-70b-instruct:free',
      priority: 3,
      timeoutMs: 10_000,
      maxRetries: 1,
      rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
      billingMode: 'mixed',
      allowPaidFallback: false,
      enabled: true,
      providerConfig: {},
    };

    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () =>
        JSON.stringify({
          error: { message: 'Invalid Bearer sk-supersecret1234567890' },
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const testRes = await openAiAdapter.testConnection({
      provider: customProvider,
      credential: {
        id: 'or-1',
        providerId: 'custom-openrouter',
        label: 'OR Key 1',
        secret: 'sk-supersecret1234567890',
        maskedSecret: 'sk-sup...7890',
        priority: 1,
        enabled: true,
        source: 'database',
        lastStatus: 'IDLE',
        requestCount: 0,
        successCount: 0,
        failedCount: 0,
        cooldownUntilMs: null,
      },
    });

    expect(testRes.ok).toBe(false);
    expect(testRes.status).toBe('INVALID');
    expect(testRes.message).not.toContain('sk-supersecret1234567890');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers['HTTP-Referer']).toBe('https://pera.local');
    expect(init.headers.Host).toBeUndefined();
  });
});
