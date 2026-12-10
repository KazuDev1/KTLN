import { AiAssistantChatService } from './ai-assistant-chat.service';
import type { AiAssistantSettingsService } from './ai-assistant-settings.service';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';

describe('AiAssistantChatService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const adminUser: AuthenticatedUser = {
    actorType: 'STAFF',
    id: 'staff-admin-1',
    role: 'ADMIN',
    roles: ['ADMIN'],
    permissions: ['FINANCIAL_DATA_READ', 'USER_READ', 'SYSTEM_CONFIG_MANAGE'],
  };

  it('normalizes leading assistant messages, fails over on 429, and records token usage', async () => {
    const cooldownKeys = new Set<string>();
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 12000,
        temperature: 0.3,
        keys: [
          { id: 'k1', label: 'Key 1', apiKey: 'AQ.Ab8KeyOne11111', source: 'database' },
          { id: 'k2', label: 'Key 2', apiKey: 'AQ.Ab8KeyTwo22222', source: 'database' },
        ],
      }),
      getPublicSettings: jest.fn().mockResolvedValue({
        section: 'ai-assistant',
        value: {
          model: 'gemini-3.5-flash-lite',
          apiKeys: [{ enabled: true }, { enabled: true }],
          usageSummary: { totalTokens: 100, totalRequests: 2, todayTokens: 50 },
        },
      }),
      isInCooldown: jest.fn((id: string) => cooldownKeys.has(id)),
      recordFailure: jest.fn((id: string) => cooldownKeys.add(id)),
      recordSuccess: jest.fn(),
    } as unknown as AiAssistantSettingsService;

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429, text: async () => 'quota' })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: 'Hệ thống đang hoạt động bình thường với 2 API key.' }],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 45,
            candidatesTokenCount: 18,
            totalTokenCount: 63,
          },
        }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    const service = new AiAssistantChatService(aiSettings);
    const result = await service.chat(adminUser, {
      messages: [
        { role: 'assistant', text: 'Xin chào! Tôi có thể giúp gì?' },
        { role: 'user', text: 'Tình hình API key thế nào?' },
      ],
      pageContext: { pathname: '/settings', title: 'Cài đặt' },
    });

    expect(result).toMatchObject({
      ok: true,
      reply: 'Hệ thống đang hoạt động bình thường với 2 API key.',
      model: 'gemini-3.5-flash-lite',
      keyLabel: 'Key 2',
      usage: { promptTokens: 45, candidatesTokens: 18, totalTokens: 63 },
    });

    const sentBody = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(sentBody.contents).toEqual([
      { role: 'user', parts: [{ text: 'Tình hình API key thế nào?' }] },
    ]);
    expect(sentBody.systemInstruction.parts[0].text).toContain('/settings');
    expect(aiSettings.recordFailure).toHaveBeenCalledWith(
      'k1',
      'QUOTA_EXCEEDED',
      expect.any(String),
    );
    expect(aiSettings.recordSuccess).toHaveBeenCalledWith(
      'k2',
      { promptTokens: 45, candidatesTokens: 18, totalTokens: 63 },
      'gemini-3.5-flash-lite',
    );
  });

  it('returns clear error message when AI assistant is disabled', async () => {
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: false,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 12000,
        keys: [],
      }),
      isInCooldown: jest.fn(),
    } as unknown as AiAssistantSettingsService;

    const service = new AiAssistantChatService(aiSettings);
    const result = await service.chat(adminUser, {
      messages: [{ role: 'user', text: 'Xin chào' }],
    });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('đang tắt');
  });

  it('routes staff chat through AiGatewayService regardless of active provider (e.g., Cloudflare)', async () => {
    const aiGateway = {
      execute: jest.fn().mockResolvedValue({
        ok: true,
        text: 'Cloudflare Workers AI đã trả lời thành công.',
        providerId: 'cloudflare',
        providerCode: 'cloudflare',
        providerName: 'Cloudflare Workers AI',
        modelId: '@cf/openai/gpt-oss-20b',
        credentialLabel: 'CF Token 1',
        latencyMs: 245,
        usage: { promptTokens: 40, completionTokens: 15, totalTokens: 55, available: true },
      }),
    };
    const aiConfig = {
      getFullDashboard: jest.fn().mockResolvedValue({
        providers: [
          { name: 'Cloudflare Workers AI', defaultModelId: '@cf/openai/gpt-oss-20b', enabled: true },
        ],
        credentials: [{ enabled: true }],
        usage: { summary: { totalRequests: 5, totalTokens: 500 } },
      }),
    };
    const aiSettings = {} as unknown as AiAssistantSettingsService;
    const service = new AiAssistantChatService(
      aiSettings,
      undefined,
      aiGateway as any,
      aiConfig as any,
    );

    const res = await service.chat(adminUser, {
      messages: [{ role: 'user', text: 'Kiểm tra hệ thống AI' }],
    });

    expect(res).toMatchObject({
      ok: true,
      reply: 'Cloudflare Workers AI đã trả lời thành công.',
      providerCode: 'cloudflare',
      providerName: 'Cloudflare Workers AI',
      model: '@cf/openai/gpt-oss-20b',
      usage: { promptTokens: 40, candidatesTokens: 15, totalTokens: 55 },
    });
  });
});
