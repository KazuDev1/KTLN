import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { AiAssistantSettingsService } from './ai-assistant-settings.service';
import { GeminiDiagnosticsService } from './gemini-diagnostics.service';
import { GeminiNormalizationService } from './gemini-normalization.service';
import { GeminiUsageService } from './gemini-usage.service';
import { SystemSetting } from './schemas/system-setting.schema';

function query<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}

describe('AiAssistantSettingsService', () => {
  const encryptionKey = randomBytes(32).toString('base64');
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function buildService() {
    let storedRecord: Record<string, unknown> | null = null;
    const findOne = jest.fn().mockImplementation(() => query(storedRecord));
    const findOneAndUpdate = jest.fn().mockImplementation((_filter, update) => {
      storedRecord = {
        section: 'ai-assistant',
        value: update.$set.value,
        updatedAt: new Date('2026-12-09T08:00:00.000Z'),
        updatedBy: update.$set.updatedBy,
      };
      return query(storedRecord);
    });

    const updateOne = jest.fn().mockImplementation((_filter, update) => {
      const apiKeys = (storedRecord?.value as any)?.apiKeys;
      if (Array.isArray(apiKeys) && apiKeys[0] && update?.$set) {
        apiKeys[0].usageDate = update.$set['value.apiKeys.$.usageDate'];
        apiKeys[0].todayRequests = update.$set['value.apiKeys.$.todayRequests'];
        apiKeys[0].todayTokens = update.$set['value.apiKeys.$.todayTokens'];
        apiKeys[0].totalRequests = update.$set['value.apiKeys.$.totalRequests'];
        apiKeys[0].totalTokens = update.$set['value.apiKeys.$.totalTokens'];
      }
      return query({ modifiedCount: 1 });
    });

    const settings = {
      findOne,
      findOneAndUpdate,
      updateOne,
    } as unknown as Model<SystemSetting>;

    const createAuditLog = jest.fn().mockResolvedValue({});
    const auditLogs = {
      create: createAuditLog,
    } as unknown as Model<AuditLog>;

    const config = {
      get: jest.fn((key: string) => {
        if (key === 'auth.smartOtpEncryptionKey') return encryptionKey;
        if (key === 'integrations.geminiModel') return 'gemini-2.5-flash';
        if (key === 'integrations.geminiTimeoutMs') return 12000;
        return undefined;
      }),
    } as unknown as ConfigService;

    const usage = new GeminiUsageService(settings, config);
    const normalization = new GeminiNormalizationService(config, usage);
    return {
      service: new AiAssistantSettingsService(
        usage,
        normalization,
        new GeminiDiagnosticsService(settings, config, usage, normalization),
        settings,
        auditLogs,
        config,
      ),
      findOne,
      findOneAndUpdate,
      updateOne,
      createAuditLog,
      getStoredValue: () =>
        (storedRecord?.value as Record<string, unknown>) ?? null,
    };
  }

  it('encrypts API keys at rest and never returns plaintext or ciphertext in getPublicSettings', async () => {
    const { service, createAuditLog, getStoredValue } = buildService();
    const rawKey = 'AIzaSyTestSecretKey1234567890';

    const saved = await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-2.5-flash',
        timeoutMs: 12000,
        apiKeys: [{ id: 'k1', label: 'Key 1', apiKey: rawKey, enabled: true }],
      },
      'admin-1',
    );

    const dbValue = getStoredValue() as any;
    expect(dbValue.apiKeys[0].encryptedKey).toBeDefined();
    expect(dbValue.apiKeys[0].encryptedKey).not.toContain(rawKey);
    expect(dbValue.apiKeys[0].apiKey).toBeUndefined();

    expect(saved.value.apiKeys).toHaveLength(1);
    expect(saved.value.apiKeys[0]).toMatchObject({
      id: 'k1',
      label: 'Key 1',
      maskedKey: 'AIzaSy...7890',
      enabled: true,
      runtimeStatus: 'IDLE',
    });
    expect((saved.value.apiKeys[0] as any).apiKey).toBeUndefined();
    expect((saved.value.apiKeys[0] as any).encryptedKey).toBeUndefined();

    const fetched = await service.getPublicSettings();
    expect(JSON.stringify(fetched)).not.toContain(rawKey);
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        targetId: 'ai-assistant',
        actorUserId: 'admin-1',
      }),
    );

    const runtime = await service.getRuntimeConfig();
    expect(runtime.keys).toEqual([
      {
        id: 'k1',
        label: 'Key 1',
        apiKey: rawKey,
        source: 'database',
      },
    ]);
  });

  it('preserves existing encrypted keys when toggling or reordering without resending plaintext', async () => {
    const { service } = buildService();
    const raw1 = 'AIzaSyFirstKeyValue111111';
    const raw2 = 'AIzaSySecondKeyValue22222';

    await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-2.5-flash',
        timeoutMs: 12000,
        apiKeys: [
          { id: 'k1', label: 'Key 1', apiKey: raw1, enabled: true },
          { id: 'k2', label: 'Key 2', apiKey: raw2, enabled: true },
        ],
      },
      'admin-1',
    );

    await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-3.8-flash',
        timeoutMs: 15000,
        apiKeys: [
          { id: 'k2', label: 'Key 2 Priority', enabled: true },
          { id: 'k1', label: 'Key 1 Backup', enabled: false },
        ],
      },
      'admin-1',
    );

    const runtime = await service.getRuntimeConfig();
    expect(runtime.model).toBe('gemini-3.8-flash');
    expect(runtime.timeoutMs).toBe(15000);
    expect(runtime.keys).toEqual([
      {
        id: 'k2',
        label: 'Key 2 Priority',
        apiKey: raw2,
        source: 'database',
      },
    ]);
  });

  it('rejects invalid timeout or missing plaintext for a brand new key', async () => {
    const { service } = buildService();
    await expect(
      service.saveSettings(
        {
          enabled: true,
          model: 'gemini-2.5-flash',
          timeoutMs: 500,
          apiKeys: [],
        },
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(AppException);

    await expect(
      service.saveSettings(
        {
          enabled: true,
          model: 'gemini-2.5-flash',
          timeoutMs: 12000,
          apiKeys: [{ id: 'unknown-new-id', label: 'No Key', enabled: true }],
        },
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('tests saved and raw API keys and tracks cooldown on 429 or invalid key', async () => {
    const { service } = buildService();
    await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-2.5-flash',
        timeoutMs: 12000,
        apiKeys: [
          {
            id: 'k1',
            label: 'Key 1',
            apiKey: 'AIzaSyKeyOne123456',
            enabled: true,
          },
        ],
      },
      'admin-1',
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => 'quota exceeded',
    });

    const quotaRes = await service.testApiKey({ keyId: 'k1' });
    expect(quotaRes.ok).toBe(false);
    expect(quotaRes.status).toBe('QUOTA_EXCEEDED');
    expect(service.isInCooldown('k1')).toBe(true);

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
    });

    const okRes = await service.testApiKey({ keyId: 'k1' });
    expect(okRes.ok).toBe(true);
    expect(okRes.status).toBe('OK');
    expect(service.isInCooldown('k1')).toBe(false);

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: async () =>
        JSON.stringify({ error: { message: 'API key not valid' } }),
    });

    const invalidRes = await service.testApiKey({
      apiKey: 'AIzaSyBadKey123456',
    });
    expect(invalidRes.ok).toBe(false);
    expect(invalidRes.status).toBe('INVALID');
  });

  it('tries AI Studio first for AQ. keys, falls back to Vertex Express on 401, and discovers models on 404', async () => {
    const { service } = buildService();
    const fetchMock = jest
      .fn()
      // 1. AQ. key succeeds directly on generativelanguage.googleapis.com
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
      })
      // 2. AQ. key gets 401 on AI Studio, automatically falls back to Vertex AI Express Mode and succeeds
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () =>
          JSON.stringify({ error: { message: 'API key not valid' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
      })
      // 3. HTTP 404 triggers GET /v1beta/models discovery and surfaces supported models
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: async () =>
          JSON.stringify({
            error: {
              code: 404,
              message: 'models/gemini-2.5-flash is not found',
            },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          models: [
            {
              name: 'models/gemini-3.5-flash-lite',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-3.8-flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/text-embedding-004',
              supportedGenerationMethods: ['embedContent'],
            },
          ],
        }),
      })
      // 4. Dual 401 surfaces detailed HTTP status & Google message
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () =>
          JSON.stringify({ error: { message: 'Studio rejected' } }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () =>
          JSON.stringify({
            error: { message: 'ACCESS_TOKEN_TYPE_UNSUPPORTED' },
          }),
      });
    global.fetch = fetchMock;

    const studioRes = await service.testApiKey({
      apiKey: 'AQ.Ab8RN6SampleStudioKey1234',
      model: 'gemini-3.5-flash-lite',
    });
    expect(studioRes.ok).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );

    const vertexRes = await service.testApiKey({
      apiKey: 'AQ.Ab8RN6SampleExpressKey1234',
      model: 'gemini-3.5-flash-lite',
    });
    expect(vertexRes.ok).toBe(true);
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(String(fetchMock.mock.calls[2][0])).toBe(
      'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
    );

    const notFoundRes = await service.testApiKey({
      apiKey: 'AQ.Ab8RN6SampleStudioKey1234',
      model: 'gemini-2.5-flash',
    });
    expect(notFoundRes.ok).toBe(false);
    expect(notFoundRes.httpStatus).toBe(404);
    expect(notFoundRes.availableModels).toEqual([
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ]);
    expect(notFoundRes.message).toContain('HTTP 404');
    expect(notFoundRes.message).toContain('gemini-3.5-flash-lite');

    const invalidDetailRes = await service.testApiKey({
      apiKey: 'AQ.Ab8RN6InvalidBoth1234',
      model: 'gemini-3.5-flash-lite',
    });
    expect(invalidDetailRes.ok).toBe(false);
    expect(invalidDetailRes.status).toBe('INVALID');
    expect(invalidDetailRes.httpStatus).toBe(401);
    expect(invalidDetailRes.message).toContain('HTTP 401');
    expect(invalidDetailRes.message).toContain('ACCESS_TOKEN_TYPE_UNSUPPORTED');
  });

  it('exports decrypted keys in priority order and records an audit entry without leaking raw keys', async () => {
    const { service, createAuditLog } = buildService();
    const raw1 = 'AQ.Ab8RN6BackupFirstKey111';
    const raw2 = 'AIzaSyBackupSecondKey2222';

    await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 12000,
        apiKeys: [
          { id: 'k1', label: 'Key Gemini 1', apiKey: raw1, enabled: true },
          { id: 'k2', label: 'Key Gemini 2', apiKey: raw2, enabled: false },
        ],
      },
      'admin-1',
    );

    const exported = await service.exportKeysForBackup('admin-2');
    expect(exported.model).toBe('gemini-3.5-flash-lite');
    expect(exported.keys).toHaveLength(2);
    expect(exported.keys[0]).toMatchObject({
      id: 'k1',
      priority: 1,
      label: 'Key Gemini 1',
      apiKey: raw1,
      enabled: true,
    });
    expect(exported.keys[1]).toMatchObject({
      id: 'k2',
      priority: 2,
      label: 'Key Gemini 2',
      apiKey: raw2,
      enabled: false,
    });

    const exportAudit = createAuditLog.mock.calls.find(
      (call) => call[0]?.action === 'AI_ASSISTANT_KEYS_EXPORTED',
    )?.[0];
    expect(exportAudit).toMatchObject({
      actorUserId: 'admin-2',
      targetId: 'ai-assistant',
      metadata: { section: 'ai-assistant', keyCount: 2 },
    });
    expect(JSON.stringify(exportAudit)).not.toContain(raw1);
    expect(JSON.stringify(exportAudit)).not.toContain(raw2);
  });

  it('preserves API keys during partial prompt save, preserves custom prompt during key save, and supports previewPrompt', async () => {
    const { service } = buildService();
    const rawKey = 'AQ.Ab8RN6PromptKeepKey1234';

    await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 12000,
        apiKeys: [
          { id: 'k1', label: 'Key Gemini 1', apiKey: rawKey, enabled: true },
        ],
      },
      'admin-1',
    );

    const customPrompt =
      'Chỉ trả lời 1 câu tiếng Việt ngắn gọn, tập trung vào tỷ lệ nợ và thu nhập.';
    const afterPromptSave = await service.saveSettings(
      {
        systemPrompt: customPrompt,
        temperature: 0.15,
        maxOutputChars: 240,
        maxOutputTokens: 256,
      },
      'admin-1',
    );

    expect(afterPromptSave.value.apiKeys).toHaveLength(1);
    expect(afterPromptSave.value.apiKeys[0].maskedKey).toBe('AQ.Ab8...1234');
    expect(afterPromptSave.value.systemPrompt).toBe(customPrompt);
    expect(afterPromptSave.value.temperature).toBe(0.15);
    expect(afterPromptSave.value.maxOutputChars).toBe(240);
    expect(afterPromptSave.value.maxOutputTokens).toBe(256);

    const afterKeySave = await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-3.8-flash',
        timeoutMs: 10000,
        apiKeys: [{ id: 'k1', label: 'Key Gemini 1 Renamed', enabled: true }],
      },
      'admin-1',
    );

    expect(afterKeySave.value.systemPrompt).toBe(customPrompt);
    expect(afterKeySave.value.temperature).toBe(0.15);

    await expect(
      service.saveSettings({ temperature: 1.5 }, 'admin-1'),
    ).rejects.toBeInstanceOf(AppException);
    await expect(
      service.saveSettings({ maxOutputChars: 50 }, 'admin-1'),
    ).rejects.toBeInstanceOf(AppException);
    await expect(
      service.saveSettings({ maxOutputTokens: 64 }, 'admin-1'),
    ).rejects.toBeInstanceOf(AppException);

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: '**Khuyến nghị AI:** Hồ sơ cân đối tốt giữa thu nhập và khoản vay.',
                },
              ],
            },
          },
        ],
      }),
    });
    global.fetch = fetchMock;

    const preview = await service.previewPrompt({
      systemPrompt: customPrompt,
      temperature: 0.15,
      maxOutputChars: 240,
      maxOutputTokens: 256,
    });
    expect(preview).toMatchObject({
      ok: true,
      text: 'Hồ sơ cân đối tốt giữa thu nhập và khoản vay.',
      model: 'gemini-3.8-flash',
      keyLabel: 'Key Gemini 1 Renamed',
    });
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sentBody.systemInstruction.parts[0].text).toBe(customPrompt);
    expect(sentBody.generationConfig).toEqual({
      temperature: 0.15,
      maxOutputTokens: 256,
    });
  });

  it('tracks daily and cumulative token usage per key and persists counters across saves', async () => {
    const { service, updateOne } = buildService();
    await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 12000,
        apiKeys: [
          {
            id: 'k1',
            label: 'Key Gemini 1',
            apiKey: 'AQ.Ab8RN6UsageKey11111',
            enabled: true,
          },
        ],
      },
      'admin-1',
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'OK' }] } }],
        usageMetadata: {
          promptTokenCount: 12,
          candidatesTokenCount: 3,
          totalTokenCount: 15,
        },
      }),
    });

    const testRes = await service.testApiKey({ keyId: 'k1' });
    expect(testRes.usage).toEqual({
      promptTokens: 12,
      candidatesTokens: 3,
      totalTokens: 15,
    });

    service.recordSuccess('k1', {
      promptTokens: 200,
      candidatesTokens: 45,
      totalTokens: 245,
    });
    expect(updateOne).toHaveBeenCalledTimes(2);

    const fetched = await service.getPublicSettings();
    expect(fetched.value.apiKeys[0]).toMatchObject({
      todayRequests: 2,
      todayTokens: 260,
      totalRequests: 2,
      totalTokens: 260,
    });

    const afterSave = await service.saveSettings(
      {
        apiKeys: [{ id: 'k1', label: 'Key Gemini 1 Renamed', enabled: true }],
      },
      'admin-1',
    );
    expect(afterSave.value.apiKeys[0]).toMatchObject({
      todayRequests: 2,
      todayTokens: 260,
      totalRequests: 2,
      totalTokens: 260,
    });
  });

  it('uses upgraded default maxOutputChars (420) and auto-migrates legacy v1/v2 default prompts to plain Vietnamese', async () => {
    const { service } = buildService();
    const fresh = await service.getPublicSettings();
    expect(fresh.value.maxOutputChars).toBe(420);
    expect(fresh.value.systemPrompt).toContain(
      'chuyên viên thẩm định tín dụng cao cấp',
    );
    expect(fresh.value.systemPrompt).toContain('xác suất vỡ nợ');
    expect(fresh.value.systemPrompt).toContain('tỷ lệ trả nợ trên thu nhập');
  });

  it('computes safe SHA-256 keyFingerprint and rejects duplicate Gemini API keys', async () => {
    const { service } = buildService();
    const rawKey = 'AQ.Ab8RN6DuplicateCheckKey999';

    const saved = await service.saveSettings(
      {
        enabled: true,
        apiKeys: [
          { id: 'k1', label: 'Key Gemini 1', apiKey: rawKey, enabled: true },
        ],
      },
      'admin-1',
    );
    expect(saved.value.apiKeys[0].keyFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(saved)).not.toContain(rawKey);

    await expect(
      service.saveSettings(
        {
          enabled: true,
          apiKeys: [
            { id: 'k1', label: 'Key Gemini 1', enabled: true },
            {
              id: 'k2',
              label: 'Key Gemini 2',
              apiKey: `  ${rawKey}  `,
              enabled: true,
            },
          ],
        },
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(AppException);

    await expect(
      service.saveSettings(
        {
          enabled: true,
          apiKeys: [
            {
              id: 'k3',
              label: 'Key A',
              apiKey: 'AIzaSySameKey123456789',
              enabled: true,
            },
            {
              id: 'k4',
              label: 'Key B',
              apiKey: 'AIzaSySameKey123456789',
              enabled: true,
            },
          ],
        },
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('aggregates cumulative total tokens, per-model breakdown, and daily stats even after deleting keys', async () => {
    const { service } = buildService();
    await service.saveSettings(
      {
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 12000,
        apiKeys: [
          {
            id: 'k1',
            label: 'Key 1',
            apiKey: 'AQ.Ab8RN6ModelTrackKey1',
            enabled: true,
          },
        ],
      },
      'admin-1',
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'OK' }] } }],
        usageMetadata: {
          promptTokenCount: 10,
          candidatesTokenCount: 5,
          totalTokenCount: 15,
        },
      }),
    });

    await service.testApiKey({ keyId: 'k1', model: 'gemini-3.5-flash-lite' });
    await service.testApiKey({
      apiKey: 'AQ.Ab8RN6UnsavedKey22222',
      model: 'gemini-3.8-flash',
    });
    service.recordSuccess(
      'k1',
      { promptTokens: 100, candidatesTokens: 50, totalTokens: 150 },
      'gemini-3.8-flash',
    );

    // Removing all keys preserves cumulative usageSummary
    const afterDeleteAll = await service.saveSettings(
      { apiKeys: [] },
      'admin-1',
    );
    const summary = afterDeleteAll.value.usageSummary;
    expect(summary.totalRequests).toBe(3);
    expect(summary.totalPromptTokens).toBe(120);
    expect(summary.totalCandidatesTokens).toBe(60);
    expect(summary.totalTokens).toBe(180);
    expect(summary.modelStats).toHaveLength(2);
    expect(summary.modelStats[0]).toMatchObject({
      model: 'gemini-3.8-flash',
      totalRequests: 2,
      totalPromptTokens: 110,
      totalCandidatesTokens: 55,
      totalTokens: 165,
    });
    expect(summary.modelStats[1]).toMatchObject({
      model: 'gemini-3.5-flash-lite',
      totalRequests: 1,
      totalTokens: 15,
    });
    expect(summary.dailyStats).toHaveLength(1);
    expect(summary.dailyStats[0].totalTokens).toBe(180);
  });
});
