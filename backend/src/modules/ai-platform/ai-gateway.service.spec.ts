import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { DEFAULT_RATE_LIMIT_CONFIG } from './ai-platform.types';
import { CloudflareProviderAdapter } from './adapters/cloudflare-provider.adapter';
import { GeminiProviderAdapter } from './adapters/gemini-provider.adapter';
import { OpenAiCompatibleProviderAdapter } from './adapters/openai-compatible-provider.adapter';
import { ProviderRegistryService } from './adapters/provider-registry.service';
import type { AiConfigMigrationService } from './ai-config-migration.service';
import { AiGatewayService } from './ai-gateway.service';
import { CredentialManagerService } from './credential-manager.service';
import type { AiCredentialEntity } from './schemas/ai-credential.schema';
import type { AiModelEntity } from './schemas/ai-model.schema';
import type { AiProviderEntity } from './schemas/ai-provider.schema';
import type { AiRoutingRuleEntity } from './schemas/ai-routing-rule.schema';
import type { AiUsageLogEntity } from './schemas/ai-usage-log.schema';

function chainQuery<T>(data: T) {
  return {
    sort: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(data),
  };
}

describe('AiGatewayService (Rotation, Shared-Account Pool, Fallback & Guards)', () => {
  const encryptionKey = randomBytes(32).toString('base64');
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function buildHarness(opts: {
    providers: Partial<AiProviderEntity>[];
    credentials: Array<{
      id: string;
      providerId: string;
      label: string;
      secret: string;
      accountId?: string | null;
      priority: number;
      enabled?: boolean;
      lastStatus?: string;
      requestCount?: number;
      failedCount?: number;
    }>;
    models: Partial<AiModelEntity>[];
    rule: Partial<AiRoutingRuleEntity>;
  }) {
    const gemini = new GeminiProviderAdapter();
    const openAi = new OpenAiCompatibleProviderAdapter();
    const cloudflare = new CloudflareProviderAdapter(openAi);
    const registry = new ProviderRegistryService(gemini, cloudflare, openAi);

    const config = {
      get: jest.fn((key: string) =>
        key === 'auth.smartOtpEncryptionKey' ? encryptionKey : undefined,
      ),
    } as unknown as ConfigService;

    const credDocs: Record<string, unknown>[] = [];
    const credModel = {
      find: jest.fn((filter: Record<string, unknown>) =>
        chainQuery(
          credDocs.filter(
            (c) =>
              (!filter.providerId || c.providerId === filter.providerId) &&
              (filter.enabled === undefined || c.enabled === filter.enabled),
          ),
        ),
      ),
      findOne: jest.fn((filter: Record<string, unknown>) =>
        chainQuery(credDocs.find((c) => c.id === filter.id) ?? null),
      ),
      updateOne: jest.fn(
        (
          filter: Record<string, unknown>,
          update: { $set?: Record<string, unknown> },
        ) => {
          const target = credDocs.find((c) => c.id === filter.id);
          if (target && update.$set) Object.assign(target, update.$set);
          return { exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };
        },
      ),
    } as unknown as Model<AiCredentialEntity>;

    const credentialManager = new CredentialManagerService(
      credModel,
      config,
      registry,
    );

    for (const c of opts.credentials) {
      const enc = credentialManager.encryptSecret(c.secret);
      credDocs.push({
        id: c.id,
        providerId: c.providerId,
        label: c.label,
        encryptedSecret: enc.encryptedSecret,
        secretFingerprint: enc.secretFingerprint,
        maskedSecret: enc.maskedSecret,
        accountId: c.accountId ?? null,
        priority: c.priority,
        enabled: c.enabled !== false,
        lastStatus: c.lastStatus ?? 'IDLE',
        requestCount: c.requestCount ?? 0,
        successCount: (c.requestCount ?? 0) - (c.failedCount ?? 0),
        failedCount: c.failedCount ?? 0,
        cooldownUntil: null,
        todayDate: '2026-12-10',
        todayRequests: 0,
        todayTokens: 0,
        totalTokens: 0,
        promptTokens: 0,
        completionTokens: 0,
      });
    }

    const providerModel = {
      find: jest.fn((filter: Record<string, unknown>) =>
        chainQuery(
          opts.providers.filter(
            (p) => filter.enabled === undefined || p.enabled === filter.enabled,
          ),
        ),
      ),
    } as unknown as Model<AiProviderEntity>;

    const modelModel = {
      find: jest.fn(() => chainQuery(opts.models)),
    } as unknown as Model<AiModelEntity>;

    const routingModel = {
      findOne: jest.fn(() => chainQuery(opts.rule)),
    } as unknown as Model<AiRoutingRuleEntity>;

    const loggedCalls: Record<string, unknown>[] = [];
    const usageLogModel = {
      create: jest.fn(async (doc: Record<string, unknown>) => {
        loggedCalls.push(doc);
        return doc;
      }),
    } as unknown as Model<AiUsageLogEntity>;

    const migration = {
      ensureMigrated: jest
        .fn()
        .mockResolvedValue({ status: 'already_migrated' }),
    } as unknown as AiConfigMigrationService;

    const gateway = new AiGatewayService(
      providerModel,
      modelModel,
      routingModel,
      usageLogModel,
      registry,
      credentialManager,
      migration,
    );

    return { gateway, loggedCalls, credentialManager };
  }

  it('rotates Gemini keys on 429 and falls back seamlessly to Cloudflare Workers AI', async () => {
    const { gateway, loggedCalls } = buildHarness({
      providers: [
        {
          id: 'gemini',
          code: 'gemini',
          name: 'Google Gemini',
          adapterType: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          authType: 'api_key',
          customHeaders: {},
          defaultModelId: 'gemini-3.5-flash-lite',
          priority: 1,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'free',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
        {
          id: 'cloudflare',
          code: 'cloudflare',
          name: 'Cloudflare Workers AI',
          adapterType: 'cloudflare',
          baseUrl:
            'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1',
          authType: 'bearer',
          customHeaders: {},
          defaultModelId: '@cf/openai/gpt-oss-20b',
          priority: 2,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'free',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
      ],
      credentials: [
        {
          id: 'g1',
          providerId: 'gemini',
          label: 'Gemini 1',
          secret: 'AIzaSyGeminiKeyOne11111',
          priority: 1,
        },
        {
          id: 'g2',
          providerId: 'gemini',
          label: 'Gemini 2',
          secret: 'AIzaSyGeminiKeyTwo22222',
          priority: 2,
        },
        {
          id: 'cf1',
          providerId: 'cloudflare',
          label: 'CF Token 1',
          secret: 'cf_token_live_1234567890',
          accountId: 'acc_cloudflare_001',
          priority: 1,
        },
      ],
      models: [
        {
          id: 'm1',
          providerId: 'gemini',
          modelId: 'gemini-3.5-flash-lite',
          enabled: true,
          billingTier: 'free',
          capabilities: {
            streaming: true,
            vision: true,
            toolCalling: true,
            structuredOutput: true,
          },
        },
        {
          id: 'm2',
          providerId: 'cloudflare',
          modelId: '@cf/openai/gpt-oss-20b',
          enabled: true,
          billingTier: 'free',
          capabilities: {
            streaming: true,
            vision: false,
            toolCalling: true,
            structuredOutput: true,
          },
        },
      ],
      rule: {
        taskKey: 'loan_recommendation',
        enabled: true,
        primaryProviderId: 'gemini',
        primaryModelId: 'gemini-3.5-flash-lite',
        fallbackTargets: [
          { providerId: 'cloudflare', modelId: '@cf/openai/gpt-oss-20b' },
        ],
        rotationStrategy: 'priority',
        temperature: 0.3,
        maxTokens: 256,
        timeoutMs: 8_000,
        maxRetries: 0,
        allowPaidFallback: false,
        requiredCapabilities: {},
      },
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => 'quota 1',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => 'quota 2',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            { message: { content: 'Khuyến nghị sinh bởi Cloudflare.' } },
          ],
          usage: { prompt_tokens: 30, completion_tokens: 15, total_tokens: 45 },
        }),
      });
    global.fetch = fetchMock;

    const res = await gateway.execute({
      taskKey: 'loan_recommendation',
      messages: [{ role: 'user', content: 'Đánh giá khoản vay' }],
    });

    expect(res).toMatchObject({
      ok: true,
      providerCode: 'cloudflare',
      modelId: '@cf/openai/gpt-oss-20b',
      credentialLabel: 'CF Token 1',
      text: 'Khuyến nghị sinh bởi Cloudflare.',
      usage: {
        promptTokens: 30,
        completionTokens: 15,
        totalTokens: 45,
        available: true,
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(loggedCalls).toHaveLength(3);
    expect(JSON.stringify(loggedCalls)).not.toContain(
      'AIzaSyGeminiKeyOne11111',
    );
    expect(JSON.stringify(loggedCalls)).not.toContain(
      'cf_token_live_1234567890',
    );
  });

  it('skips sibling Cloudflare tokens on the same Account ID after 429 and jumps to a different Account ID', async () => {
    const { gateway } = buildHarness({
      providers: [
        {
          id: 'cloudflare',
          code: 'cloudflare',
          name: 'Cloudflare Workers AI',
          adapterType: 'cloudflare',
          baseUrl:
            'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1',
          authType: 'bearer',
          customHeaders: {},
          defaultModelId: '@cf/openai/gpt-oss-20b',
          priority: 1,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'free',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
      ],
      credentials: [
        {
          id: 'cf-a1',
          providerId: 'cloudflare',
          label: 'AccA Token1',
          secret: 'cf_a1_secret_1111',
          accountId: 'account_aaaa1111',
          priority: 1,
        },
        {
          id: 'cf-a2',
          providerId: 'cloudflare',
          label: 'AccA Token2',
          secret: 'cf_a2_secret_2222',
          accountId: 'account_aaaa1111',
          priority: 2,
        },
        {
          id: 'cf-b1',
          providerId: 'cloudflare',
          label: 'AccB Token1',
          secret: 'cf_b1_secret_3333',
          accountId: 'account_bbbb2222',
          priority: 3,
        },
      ],
      models: [],
      rule: {
        taskKey: 'general',
        enabled: true,
        primaryProviderId: 'cloudflare',
        primaryModelId: '@cf/openai/gpt-oss-20b',
        fallbackTargets: [],
        rotationStrategy: 'priority',
        allowPaidFallback: false,
        maxRetries: 0,
      },
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => 'account quota',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: 'Handled by Account B' } }],
        }),
      });
    global.fetch = fetchMock;

    const res = await gateway.execute({
      taskKey: 'general',
      messages: [{ role: 'user', content: 'ping' }],
    });

    expect(res.ok).toBe(true);
    expect(res.credentialLabel).toBe('AccB Token1');
    // Must only make 2 HTTP calls — AccA Token2 was skipped because Account A hit 429
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('account_bbbb2222');
  });

  it('blocks automatic fallback to paid providers unless allowPaidFallback is enabled and enforces requiredCapabilities', async () => {
    const { gateway } = buildHarness({
      providers: [
        {
          id: 'gemini',
          code: 'gemini',
          name: 'Google Gemini',
          adapterType: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          authType: 'api_key',
          customHeaders: {},
          defaultModelId: 'gemini-3.5-flash-lite',
          priority: 1,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'free',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
        {
          id: 'openai',
          code: 'openai',
          name: 'OpenAI Paid',
          adapterType: 'openai_compatible',
          baseUrl: 'https://api.openai.com/v1',
          authType: 'bearer',
          customHeaders: {},
          defaultModelId: 'gpt-4o-mini',
          priority: 2,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'paid',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
        {
          id: 'cloudflare',
          code: 'cloudflare',
          name: 'Cloudflare Workers AI',
          adapterType: 'cloudflare',
          baseUrl:
            'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1',
          authType: 'bearer',
          customHeaders: {},
          defaultModelId: '@cf/openai/gpt-oss-20b',
          priority: 3,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'free',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
      ],
      credentials: [
        {
          id: 'g1',
          providerId: 'gemini',
          label: 'G1',
          secret: 'AIzaSyKeyOne11111111',
          priority: 1,
        },
        {
          id: 'o1',
          providerId: 'openai',
          label: 'Paid1',
          secret: 'sk-paidkey1234567890',
          priority: 1,
        },
        {
          id: 'c1',
          providerId: 'cloudflare',
          label: 'CF1',
          secret: 'cf_token1234567890',
          accountId: 'acc_free1234',
          priority: 1,
        },
      ],
      models: [
        {
          id: 'm-g',
          providerId: 'gemini',
          modelId: 'gemini-3.5-flash-lite',
          enabled: true,
          billingTier: 'free',
          capabilities: {
            streaming: true,
            vision: true,
            toolCalling: true,
            structuredOutput: true,
          },
        },
        {
          id: 'm-o',
          providerId: 'openai',
          modelId: 'gpt-4o-mini',
          enabled: true,
          billingTier: 'paid',
          capabilities: {
            streaming: true,
            vision: true,
            toolCalling: true,
            structuredOutput: true,
          },
        },
        {
          id: 'm-c',
          providerId: 'cloudflare',
          modelId: '@cf/openai/gpt-oss-20b',
          enabled: true,
          billingTier: 'free',
          capabilities: {
            streaming: true,
            vision: false,
            toolCalling: true,
            structuredOutput: true,
          },
        },
      ],
      rule: {
        taskKey: 'general',
        enabled: true,
        primaryProviderId: 'gemini',
        primaryModelId: 'gemini-3.5-flash-lite',
        fallbackTargets: [
          { providerId: 'openai', modelId: 'gpt-4o-mini' },
          { providerId: 'cloudflare', modelId: '@cf/openai/gpt-oss-20b' },
        ],
        rotationStrategy: 'priority',
        allowPaidFallback: false,
        requiredCapabilities: { vision: true },
        maxRetries: 0,
      },
    });

    const fetchMock = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 429,
      text: async () => 'quota',
    });
    global.fetch = fetchMock;

    const res = await gateway.execute({
      taskKey: 'general',
      messages: [{ role: 'user', content: 'Analyze document image' }],
    });

    // Paid OpenAI was skipped (allowPaidFallback=false), Cloudflare skipped (vision=false)
    expect(res.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('executes multi-step tool loop, accumulates usage across rounds, and falls back to plain text when no model has toolCalling', async () => {
    const { gateway } = buildHarness({
      providers: [
        {
          id: 'gemini',
          code: 'gemini',
          name: 'Google Gemini',
          adapterType: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          authType: 'api_key',
          customHeaders: {},
          defaultModelId: 'gemini-3.5-flash-lite',
          priority: 1,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'free',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
      ],
      credentials: [
        {
          id: 'g1',
          providerId: 'gemini',
          label: 'G1',
          secret: 'AIzaSyKeyOne11111111',
          priority: 1,
        },
      ],
      models: [
        {
          id: 'm-g',
          providerId: 'gemini',
          modelId: 'gemini-3.5-flash-lite',
          enabled: true,
          billingTier: 'free',
          capabilities: {
            streaming: true,
            vision: true,
            toolCalling: true,
            structuredOutput: true,
          },
        },
      ],
      rule: {
        taskKey: 'staff_chatbot',
        enabled: true,
        primaryProviderId: 'gemini',
        primaryModelId: 'gemini-3.5-flash-lite',
        fallbackTargets: [],
        rotationStrategy: 'priority',
        allowPaidFallback: false,
        requiredCapabilities: {},
        maxRetries: 0,
      },
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: 'get_high_risk_loans',
                      args: { limit: 3 },
                    },
                  },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 25,
            candidatesTokenCount: 8,
            totalTokenCount: 33,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: 'Tìm thấy 1 khoản vay rủi ro cao.' }],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 40,
            candidatesTokenCount: 15,
            totalTokenCount: 55,
          },
        }),
      });
    global.fetch = fetchMock;

    const executeTool = jest
      .fn()
      .mockResolvedValue({ count: 1, loans: [{ id: 'loan-9' }] });
    const result = await gateway.executeToolLoop({
      taskKey: 'staff_chatbot',
      messages: [{ role: 'user', content: 'Tìm hồ sơ vay rủi ro cao' }],
      tools: [
        {
          name: 'get_high_risk_loans',
          description: 'Find high-risk loans',
          parameters: {
            type: 'object',
            properties: { limit: { type: 'number' } },
          },
        },
      ],
      executeTool,
    });

    expect(result.ok).toBe(true);
    expect(result.text).toBe('Tìm thấy 1 khoản vay rủi ro cao.');
    expect(result.executedTools).toEqual(['get_high_risk_loans']);
    expect(result.toolRounds).toBe(1);
    expect(result.usage).toEqual({
      promptTokens: 65,
      completionTokens: 23,
      totalTokens: 88,
      available: true,
    });
    expect(executeTool).toHaveBeenCalledTimes(1);

    // Non-tool-capable fallback test
    const plainHarness = buildHarness({
      providers: [
        {
          id: 'local',
          code: 'ollama',
          name: 'Ollama',
          adapterType: 'openai_compatible',
          baseUrl: 'http://localhost:11434/v1',
          authType: 'none',
          customHeaders: {},
          defaultModelId: 'basic-chat',
          priority: 1,
          timeoutMs: 8_000,
          maxRetries: 0,
          rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
          billingMode: 'free',
          allowPaidFallback: false,
          enabled: true,
          providerConfig: {},
        },
      ],
      credentials: [],
      models: [
        {
          id: 'm-local',
          providerId: 'local',
          modelId: 'basic-chat',
          enabled: true,
          billingTier: 'free',
          capabilities: {
            streaming: true,
            vision: false,
            toolCalling: false,
            structuredOutput: false,
          },
        },
      ],
      rule: {
        taskKey: 'staff_chatbot',
        enabled: true,
        primaryProviderId: 'local',
        primaryModelId: 'basic-chat',
        fallbackTargets: [],
        rotationStrategy: 'priority',
        allowPaidFallback: false,
        requiredCapabilities: {},
        maxRetries: 0,
      },
    });
    const plainFetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'Trả lời văn bản thuần.' } }],
      }),
    });
    global.fetch = plainFetch;

    const fallbackRes = await plainHarness.gateway.executeToolLoop({
      taskKey: 'staff_chatbot',
      messages: [{ role: 'user', content: 'Xin chào' }],
      tools: [
        {
          name: 'get_high_risk_loans',
          description: 'Find high-risk loans',
          parameters: { type: 'object' },
        },
      ],
      executeTool: jest.fn(),
    });

    expect(fallbackRes.ok).toBe(true);
    expect(fallbackRes.text).toBe('Trả lời văn bản thuần.');
    expect(fallbackRes.executedTools).toEqual([]);
  });
});
