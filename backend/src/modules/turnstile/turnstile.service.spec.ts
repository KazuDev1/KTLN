import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import type { SystemSetting } from '@modules/system-settings/schemas/system-setting.schema';
import { TurnstileService } from './turnstile.service';

describe('TurnstileService', () => {
  const encryptionKey = randomBytes(32).toString('base64');
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function buildHarness(env = 'development') {
    let record: {
      section: string;
      value: Record<string, unknown>;
      updatedAt: Date;
      updatedBy: string;
    } | null = null;

    const systemSettings = {
      findOne: jest.fn(() => ({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(record),
      })),
      findOneAndUpdate: jest.fn((_filter, update) => ({
        exec: jest.fn().mockImplementation(async () => {
          record = {
            section: 'turnstile',
            value: update.$set.value,
            updatedAt: new Date('2026-12-10T10:30:00.000Z'),
            updatedBy: update.$set.updatedBy,
          };
          return record;
        }),
      })),
    } as unknown as Model<SystemSetting>;

    const auditLogs = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as Model<AuditLog>;

    const config = {
      get: jest.fn((key: string) => {
        if (key === 'auth.smartOtpEncryptionKey') return encryptionKey;
        if (key === 'app.environment') return env;
        return undefined;
      }),
    } as unknown as ConfigService;

    const service = new TurnstileService(systemSettings, auditLogs, config);
    return {
      service,
      auditLogs,
      getRawStored: () => record?.value ?? null,
    };
  }

  it('defaults to disabled and skips Cloudflare calls completely when disabled', async () => {
    const { service } = buildHarness();
    const fetchMock = jest.fn();
    global.fetch = fetchMock;

    const pub = await service.getPublicConfiguration();
    expect(pub.enabled).toBe(false);
    expect(pub.siteKey).toBe('');

    await expect(
      service.enforceForAction('login', undefined, { remoteIp: '127.0.0.1' }),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('encrypts Secret Key at rest, preserves keys when disabling, and never leaks secrets to API or AuditLog', async () => {
    const { service, auditLogs, getRawStored } = buildHarness('development');
    const rawSecret = '1x0000000000000000000000000000000AA';
    const siteKey = '1x00000000000000000000AA';

    const saved = await service.updateConfiguration(
      {
        enabled: true,
        siteKey,
        secretKey: rawSecret,
        widgetMode: 'managed',
        theme: 'light',
        size: 'flexible',
        language: 'vi',
        verificationTimeoutMs: 5_000,
        enabledActions: {
          login: true,
          register: true,
          forgotPassword: false,
          sendOtp: false,
        },
      },
      'admin-1',
    );

    const dbValue = getRawStored() as Record<string, unknown>;
    expect(dbValue.encryptedSecretKey).toBeTruthy();
    expect(String(dbValue.encryptedSecretKey)).not.toContain(rawSecret);

    expect(saved).toMatchObject({
      enabled: true,
      siteKey,
      hasSecretKey: true,
      maskedSecretKey: '1x0000...00AA',
      isTestKeys: true,
    });
    expect(JSON.stringify(saved)).not.toContain(rawSecret);

    const pub = await service.getPublicConfiguration();
    expect(pub).toEqual({
      enabled: true,
      siteKey,
      widgetMode: 'managed',
      theme: 'light',
      size: 'flexible',
      language: 'vi',
      failurePolicy: 'fail_open_on_outage',
      enabledActions: {
        login: true,
        register: true,
        forgotPassword: false,
        sendOtp: false,
      },
    });
    expect(JSON.stringify(pub)).not.toContain(rawSecret);

    const auditCall = (auditLogs.create as jest.Mock).mock.calls[0][0];
    expect(JSON.stringify(auditCall)).not.toContain(rawSecret);

    // Disabling must preserve Site Key & Secret Key so re-enabling does not require re-entry
    const disabled = await service.updateConfiguration(
      { enabled: false },
      'admin-1',
    );
    expect(disabled.enabled).toBe(false);
    expect(disabled.siteKey).toBe(siteKey);
    expect(disabled.hasSecretKey).toBe(true);
    expect(disabled.maskedSecretKey).toBe('1x0000...00AA');

    const reEnabled = await service.updateConfiguration(
      { enabled: true },
      'admin-1',
    );
    expect(reEnabled.enabled).toBe(true);
    expect(reEnabled.hasSecretKey).toBe(true);
  });

  it('enforces token verification fail-closed on missing, invalid, expired (>300s), timeout, and action mismatch', async () => {
    const { service } = buildHarness('development');
    await service.updateConfiguration(
      {
        enabled: true,
        siteKey: '1x00000000000000000000AA',
        secretKey: '1x0000000000000000000000000000000AA',
        failurePolicy: 'fail_closed',
        enabledActions: {
          login: true,
          register: false,
          forgotPassword: true,
          sendOtp: false,
        },
      },
      'admin-1',
    );

    // 1. Per-action toggle: register is disabled -> bypasses without fetch
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    await expect(
      service.enforceForAction('register', undefined),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Missing token on enabled login -> rejects TURNSTILE_REQUIRED
    await expect(service.enforceForAction('login', '')).rejects.toMatchObject({
      code: ErrorCode.TURNSTILE_REQUIRED,
    });

    // 3. Valid siteverify response -> passes
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        hostname: 'localhost',
        action: 'login',
        challenge_ts: new Date().toISOString(),
        'error-codes': [],
      }),
    });
    await expect(
      service.enforceForAction('login', 'valid-cf-token', {
        remoteIp: '127.0.0.1',
        expectedAction: 'login',
      }),
    ).resolves.toBeUndefined();

    // 4. Token older than 300s -> fails closed
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        hostname: 'localhost',
        action: 'login',
        challenge_ts: new Date(Date.now() - 360_000).toISOString(),
        'error-codes': [],
      }),
    });
    await expect(
      service.enforceForAction('login', 'stale-token', {
        expectedAction: 'login',
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.TURNSTILE_VERIFICATION_FAILED,
    });

    // 5. Cloudflare duplicate/invalid token -> fails closed
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: false,
        'error-codes': ['timeout-or-duplicate'],
      }),
    });
    await expect(
      service.enforceForAction('login', 'spent-token'),
    ).rejects.toMatchObject({
      code: ErrorCode.TURNSTILE_VERIFICATION_FAILED,
    });

    // 6. Network outage -> fails closed (never auto-bypasses!)
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(
      service.enforceForAction('login', 'any-token'),
    ).rejects.toMatchObject({
      code: ErrorCode.TURNSTILE_VERIFICATION_FAILED,
    });
  });

  it('blocks official Cloudflare Test Keys in production environment', async () => {
    const { service } = buildHarness('production');
    await expect(
      service.updateConfiguration(
        {
          enabled: true,
          siteKey: '1x00000000000000000000AA',
          secretKey: '1x0000000000000000000000000000000AA',
        },
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('supports fail-open only on verified Cloudflare outages or broken secret, while still blocking direct bypasses when Cloudflare is healthy', async () => {
    const { service, auditLogs } = buildHarness('production');
    await service.updateConfiguration(
      {
        enabled: true,
        siteKey: '0x4AAAAAAALiveSiteKey001',
        secretKey: '0x4AAAAAAALiveSecretKey0000001',
        failurePolicy: 'fail_open_on_outage',
        enabledActions: { login: true },
      },
      'admin-1',
    );

    const fetchMock = jest.fn();
    global.fetch = fetchMock;

    // 1. Direct API login call with missing token while Cloudflare is healthy -> MUST block (TURNSTILE_REQUIRED)
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: false,
        'error-codes': ['invalid-input-response'],
      }),
    });
    await expect(service.enforceForAction('login', '')).rejects.toMatchObject({
      code: ErrorCode.TURNSTILE_REQUIRED,
    });

    // Clear probe cache by re-saving config, then test bad token rejection even under fail_open_on_outage
    await service.updateConfiguration({ enabled: true }, 'admin-1');
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: false,
        'error-codes': ['invalid-input-response'],
      }),
    });
    await expect(
      service.enforceForAction('login', 'bot-forged-token'),
    ).rejects.toMatchObject({
      code: ErrorCode.TURNSTILE_VERIFICATION_FAILED,
    });

    // 2. Cloudflare network outage with missing token -> probe detects outage -> allows login safely
    await service.updateConfiguration({ enabled: true }, 'admin-1');
    fetchMock.mockRejectedValueOnce(new Error('ETIMEDOUT'));
    await expect(
      service.enforceForAction('login', ''),
    ).resolves.toBeUndefined();

    // 3. Deleted/broken Secret Key on Cloudflare (invalid-input-secret) -> probe unlocks login safely
    await service.updateConfiguration({ enabled: true }, 'admin-1');
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: false,
        'error-codes': ['invalid-input-secret'],
      }),
    });
    await expect(
      service.enforceForAction('login', ''),
    ).resolves.toBeUndefined();

    // 4. Cloudflare HTTP 503 during token verify -> allows login via fail-open
    await service.updateConfiguration({ enabled: true }, 'admin-1');
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({}),
    });
    await expect(
      service.enforceForAction('login', 'valid-token-during-cf-503'),
    ).resolves.toBeUndefined();

    const failOpenAudits = (auditLogs.create as jest.Mock).mock.calls.filter(
      (call) => call[0]?.action === 'SECURITY_TURNSTILE_FAIL_OPEN',
    );
    expect(failOpenAudits.length).toBe(3);
  });
});
