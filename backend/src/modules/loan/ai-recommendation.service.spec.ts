import { ConfigService } from '@nestjs/config';
import {
  AiAssistantSettingsService,
  type RuntimeAiAssistantConfig,
} from '@modules/system-settings/ai-assistant-settings.service';
import {
  AiRecommendationService,
  type AiRecommendationContext,
} from './ai-recommendation.service';

const baseContext: AiRecommendationContext = {
  probabilityOfDefault: 0.142,
  riskLevel: 'MEDIUM',
  modelScore: 685,
  loanAmountVnd: 30_000_000,
  termMonths: 12,
  annualInterestRate: 16.5,
  purpose: 'Mở rộng kinh doanh',
  monthlyIncomeVnd: 18_000_000,
  loanPercentIncome: 0.139,
  age: 31,
  employmentLengthYears: 4,
  homeOwnership: 'RENT',
  creditHistoryLengthYears: 5,
  internalCreditScore: 645,
  creditRating: 'GOOD',
  debtGroup: 1,
  supportingDocumentCount: 2,
};

describe('AiRecommendationService', () => {
  const originalFetch = global.fetch;
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    jest.restoreAllMocks();
  });

  it('returns fallback NOT_CONFIGURED when GEMINI_API_KEY is empty', async () => {
    delete process.env.GEMINI_API_KEY;
    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(config);

    expect(service.isConfigured()).toBe(false);
    const result = await service.generateRecommendation(baseContext);
    expect(result).toEqual({
      text: null,
      source: 'fallback',
      reason: 'NOT_CONFIGURED',
    });
  });

  it('calls Gemini with x-goog-api-key header, sends no PII, and strips formatting prefixes', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: '**Khuyến nghị AI:** PD ở mức 14,2% với tỷ lệ vay/thu nhập 13,9% khá an toàn; cần xác minh sao kê thu nhập và 2 tài liệu đính kèm trước khi duyệt.',
                },
              ],
            },
          },
        ],
      }),
    });
    global.fetch = fetchMock;

    const config = {
      get: jest.fn((key: string) => {
        if (key === 'integrations.geminiApiKey') return 'secret-gemini-key';
        if (key === 'integrations.geminiModel') return 'gemini-2.5-flash';
        if (key === 'integrations.geminiTimeoutMs') return 5000;
        return undefined;
      }),
    } as unknown as ConfigService;

    const service = new AiRecommendationService(config);
    const result = await service.generateRecommendation({
      ...baseContext,
      debtGroup: null,
    });

    expect(result).toMatchObject({
      text: 'PD ở mức 14,2% với tỷ lệ vay/thu nhập 13,9% khá an toàn; cần xác minh sao kê thu nhập và 2 tài liệu đính kèm trước khi duyệt.',
      source: 'gemini',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(init.body).toContain('Nhóm nợ: Chưa xác minh');
    expect(String(url)).toContain('/models/gemini-2.5-flash:generateContent');
    expect(String(url)).not.toContain('secret-gemini-key');
    expect(init.headers['x-goog-api-key']).toBe('secret-gemini-key');
  });

  it('returns QUOTA_EXCEEDED fallback on HTTP 429 without throwing', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
    });

    const config = {
      get: jest.fn((key: string) =>
        key === 'integrations.geminiApiKey' ? 'secret-gemini-key' : undefined,
      ),
    } as unknown as ConfigService;

    const service = new AiRecommendationService(config);
    const result = await service.generateRecommendation(baseContext);
    expect(result).toEqual({
      text: null,
      source: 'fallback',
      reason: 'QUOTA_EXCEEDED',
    });
  });

  it('automatically fails over to the next key on HTTP 429 and skips cooled-down keys on subsequent calls', async () => {
    const healthMap = new Map<
      string,
      { status: any; cooldownUntil: number | null }
    >();
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        model: 'gemini-2.5-flash',
        timeoutMs: 8000,
        keys: [
          {
            id: 'k1',
            label: 'Key 1',
            apiKey: 'key-1-secret',
            source: 'database',
          },
          {
            id: 'k2',
            label: 'Key 2',
            apiKey: 'key-2-secret',
            source: 'database',
          },
        ],
      } satisfies RuntimeAiAssistantConfig),
      isInCooldown: jest.fn((id: string) => {
        const entry = healthMap.get(id);
        return Boolean(
          entry?.cooldownUntil && entry.cooldownUntil > Date.now(),
        );
      }),
      getRuntimeStatus: jest.fn(
        (id: string) => healthMap.get(id)?.status ?? 'IDLE',
      ),
      recordSuccess: jest.fn((id: string) => {
        healthMap.set(id, { status: 'OK', cooldownUntil: null });
      }),
      recordFailure: jest.fn((id: string, reason: string) => {
        healthMap.set(id, {
          status: reason,
          cooldownUntil: Date.now() + 60_000,
        });
      }),
    } as unknown as AiAssistantSettingsService;

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: 'Khuyến nghị từ Key 2.' }] } },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Gọi thẳng Key 2.' }] } }],
        }),
      });
    global.fetch = fetchMock;

    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(config, aiSettings);

    expect(await service.hasConfiguredKeys()).toBe(true);

    const first = await service.generateRecommendation(baseContext);
    expect(first).toEqual({
      text: 'Khuyến nghị từ Key 2.',
      source: 'gemini',
      keyId: 'k2',
      keyLabel: 'Key 2',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].headers['x-goog-api-key']).toBe(
      'key-1-secret',
    );
    expect(fetchMock.mock.calls[1][1].headers['x-goog-api-key']).toBe(
      'key-2-secret',
    );

    const second = await service.generateRecommendation(baseContext);
    expect(second.text).toBe('Gọi thẳng Key 2.');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][1].headers['x-goog-api-key']).toBe(
      'key-2-secret',
    );
  });

  it('fails over when the first key is rejected as invalid (HTTP 400 API_KEY_INVALID)', async () => {
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        model: 'gemini-2.5-flash',
        timeoutMs: 8000,
        keys: [
          { id: 'k1', label: 'Key Bad', apiKey: 'bad-key', source: 'database' },
          {
            id: 'k2',
            label: 'Key Good',
            apiKey: 'good-key',
            source: 'database',
          },
        ],
      } satisfies RuntimeAiAssistantConfig),
      isInCooldown: jest.fn().mockReturnValue(false),
      getRuntimeStatus: jest.fn().mockReturnValue('IDLE'),
      recordSuccess: jest.fn(),
      recordFailure: jest.fn(),
    } as unknown as AiAssistantSettingsService;

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: async () => 'API key not valid',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: 'Thành công qua Key Good.' }] } },
          ],
        }),
      });
    global.fetch = fetchMock;

    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(config, aiSettings);
    const result = await service.generateRecommendation(baseContext);

    expect(result).toEqual({
      text: 'Thành công qua Key Good.',
      source: 'gemini',
      keyId: 'k2',
      keyLabel: 'Key Good',
    });
    expect(aiSettings.recordFailure).toHaveBeenCalledWith(
      'k1',
      'INVALID',
      expect.any(String),
    );
  });

  it('returns DISABLED without calling fetch when AI assistant is disabled in settings', async () => {
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: false,
        model: 'gemini-2.5-flash',
        timeoutMs: 8000,
        keys: [
          {
            id: 'k1',
            label: 'Key 1',
            apiKey: 'key-1-secret',
            source: 'database',
          },
        ],
      } satisfies RuntimeAiAssistantConfig),
      isInCooldown: jest.fn().mockReturnValue(false),
    } as unknown as AiAssistantSettingsService;
    const fetchMock = jest.fn();
    global.fetch = fetchMock;

    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(config, aiSettings);

    expect(await service.hasConfiguredKeys()).toBe(false);
    const result = await service.generateRecommendation(baseContext);
    expect(result).toEqual({
      text: null,
      source: 'fallback',
      reason: 'DISABLED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tries AI Studio first for AQ. keys and falls back to Vertex AI Express Mode on 401 during generation', async () => {
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 8000,
        keys: [
          {
            id: 'k-express',
            label: 'Key Gemini 1',
            apiKey: 'AQ.Ab8RN6ExpressKey1234',
            source: 'database',
          },
        ],
      } satisfies RuntimeAiAssistantConfig),
      isInCooldown: jest.fn().mockReturnValue(false),
      getRuntimeStatus: jest.fn().mockReturnValue('IDLE'),
      recordSuccess: jest.fn(),
      recordFailure: jest.fn(),
    } as unknown as AiAssistantSettingsService;

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'UNAUTHENTICATED',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: 'Khuyến nghị Vertex Express.' }] } },
          ],
        }),
      });
    global.fetch = fetchMock;

    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(config, aiSettings);
    const result = await service.generateRecommendation(baseContext);

    expect(result).toMatchObject({
      text: 'Khuyến nghị Vertex Express.',
      source: 'gemini',
      keyId: 'k-express',
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
    );
  });

  it('sends custom systemInstruction, temperature, maxOutputTokens, and truncates to maxOutputChars', async () => {
    const customPrompt =
      'Chỉ phân tích rủi ro vỡ nợ bằng 1 câu ngắn và kết luận Duyệt hoặc Từ chối.';
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 8000,
        systemPrompt: customPrompt,
        temperature: 0.1,
        maxOutputChars: 110,
        maxOutputTokens: 256,
        keys: [
          {
            id: 'k1',
            label: 'Key Gemini 1',
            apiKey: 'AQ.Ab8RN6PromptKey1234',
            source: 'database',
          },
        ],
      } satisfies RuntimeAiAssistantConfig),
      isInCooldown: jest.fn().mockReturnValue(false),
      getRuntimeStatus: jest.fn().mockReturnValue('IDLE'),
      recordSuccess: jest.fn(),
      recordFailure: jest.fn(),
    } as unknown as AiAssistantSettingsService;

    const longText =
      'Rủi ro ở mức kiểm soát với thu nhập ổn định và hồ sơ rõ ràng, đề xuất tiếp tục quy trình duyệt chuẩn theo hạn mức hiện hành của PERA.';
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: longText }] } }],
        usageMetadata: {
          promptTokenCount: 180,
          candidatesTokenCount: 42,
          totalTokenCount: 222,
        },
      }),
    });
    global.fetch = fetchMock;

    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(config, aiSettings);
    const result = await service.generateRecommendation(baseContext);

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sentBody.systemInstruction.parts[0].text).toBe(customPrompt);
    expect(sentBody.generationConfig).toEqual({
      temperature: 0.1,
      maxOutputTokens: 256,
    });
    expect(aiSettings.recordSuccess).toHaveBeenCalledWith('k1', {
      promptTokens: 180,
      candidatesTokens: 42,
      totalTokens: 222,
    });
    expect(result.source).toBe('gemini');
    expect(result.text?.length).toBeLessThanOrEqual(110);
  });

  it('formats enriched PERA financial metrics (EMI, DTI, existing debt, history, eKYC) in buildDataPrompt without PII', () => {
    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(config);

    const dataPrompt = service.buildDataPrompt({
      ...baseContext,
      estimatedMonthlyPaymentVnd: 2_730_000,
      monthlyDtiPercent: 15.2,
      activeLoanCount: 1,
      existingOutstandingPrincipalVnd: 15_000_000,
      completedLoanCount: 2,
      overdueOrDefaultedLoanCount: 0,
      rejectedLoanCount: 1,
      completedRepaymentCount: 14,
      maxPerLoanLimitVnd: 60_000_000,
      totalBorrowingLimitVnd: 120_000_000,
      ekycVerified: true,
      supportingDocumentSummary: '2 tài liệu PDF',
    });

    expect(dataPrompt).toContain('2.73 triệu VND/tháng');
    expect(dataPrompt).toContain('Tỷ lệ trả nợ trên thu nhập tháng: 15.2%');
    expect(dataPrompt).toContain('trần/khoản 60 triệu, tổng hạn mức 120 triệu');
    expect(dataPrompt).toContain(
      'đang mở/gọi vốn 1 khoản (dư nợ hiện tại 15.0 triệu)',
    );
    expect(dataPrompt).toContain('đã tất toán 2 khoản');
    expect(dataPrompt).toContain('từng bị từ chối 1 lần');
    expect(dataPrompt).toContain('đã thanh toán 14 kỳ nợ');
    expect(dataPrompt).toContain('Xác thực danh tính (eKYC): Đã xác thực');
    expect(dataPrompt).toContain(
      'Tài liệu chứng minh đã nộp: 2 tệp (2 tài liệu PDF)',
    );
  });

  it('switches seamlessly to Cloudflare Workers AI via AiGatewayService without modifying business logic', async () => {
    const aiGateway = {
      resolveRoutingRule: jest.fn().mockResolvedValue({
        taskKey: 'loan_recommendation',
        enabled: true,
        maxOutputChars: 350,
      }),
      hasAvailableProviderForTask: jest.fn().mockResolvedValue(true),
      execute: jest.fn().mockResolvedValue({
        ok: true,
        text: '**Khuyến nghị AI:** Hồ sơ cân đối tốt, đề xuất duyệt chuẩn.',
        providerId: 'cloudflare',
        providerCode: 'cloudflare',
        providerName: 'Cloudflare Workers AI',
        modelId: '@cf/openai/gpt-oss-20b',
        credentialId: 'cf-1',
        credentialLabel: 'CF Token 1',
        latencyMs: 310,
      }),
    };
    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new AiRecommendationService(
      config,
      undefined,
      aiGateway as any,
    );

    expect(await service.hasConfiguredKeys()).toBe(true);
    const result = await service.generateRecommendation(baseContext);
    expect(result).toMatchObject({
      source: 'ai',
      providerCode: 'cloudflare',
      providerName: 'Cloudflare Workers AI',
      model: '@cf/openai/gpt-oss-20b',
      text: 'Hồ sơ cân đối tốt, đề xuất duyệt chuẩn.',
    });
  });
});
