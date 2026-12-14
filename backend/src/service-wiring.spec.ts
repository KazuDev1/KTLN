import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuthModule } from '@modules/auth/auth.module';
import { AUTH_PROVIDERS } from '@modules/auth/auth.providers';
import { AuthService } from '@modules/auth/auth.service';
import { SystemSettingsModule } from '@modules/system-settings/system-settings.module';
import { GeminiUsageService } from '@modules/system-settings/gemini-usage.service';
import { GeminiNormalizationService } from '@modules/system-settings/gemini-normalization.service';
import { GeminiDiagnosticsService } from '@modules/system-settings/gemini-diagnostics.service';
import { AiAssistantSettingsService } from '@modules/system-settings/ai-assistant-settings.service';
import { ContractSmartCaPollService } from '@modules/contract/contract-smart-ca-poll.service';
import { SmartCaOAuthService } from '@modules/smart-ca/smart-ca-oauth.service';
import { SmartCaSigningTransaction } from '@modules/contract/schemas/smart-ca-signing-transaction.schema';
import { createTestService } from '@common/service-test.fixture';

it('registers authentication dependencies in the owning module', () => {
  expect(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AuthModule)).toEqual(
    expect.arrayContaining([AuthService, ...AUTH_PROVIDERS]),
  );
});

it('shares Gemini cooldowns within one module and isolates separate keys and contexts', async () => {
  const providers = [
    AiAssistantSettingsService,
    GeminiUsageService,
    GeminiNormalizationService,
    GeminiDiagnosticsService,
  ];
  expect(
    Reflect.getMetadata(MODULE_METADATA.PROVIDERS, SystemSettingsModule),
  ).toEqual(expect.arrayContaining(providers));
  const build = () =>
    Test.createTestingModule({ providers })
      .useMocker(() => ({}))
      .compile();
  const a = await build(),
    b = await build();
  try {
    const settings = a.get(AiAssistantSettingsService);
    settings.recordFailure('first', 'QUOTA_EXCEEDED');
    expect(a.get(GeminiUsageService).isInCooldown('first')).toBe(true);
    expect(settings.isInCooldown('second')).toBe(false);
    expect(b.get(AiAssistantSettingsService).isInCooldown('first')).toBe(false);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});

it('coalesces only matching SmartCA polls and releases failed requests', async () => {
  const getAccessToken = jest.fn().mockRejectedValue(new Error('test outage'));
  const polls = await createTestService(ContractSmartCaPollService, {}, [
    { provide: ConfigService, useValue: { get: () => 1000 } },
    { provide: SmartCaOAuthService, useValue: { getAccessToken } },
  ]);
  const transaction = (id: string) =>
    Object.assign(new SmartCaSigningTransaction(), {
      id,
      borrowerId: id,
      provider: 'VNPT_SMART_CA',
      status: 'PENDING_USER_CONFIRMATION',
      providerTransactionId: id,
    });
  const first = polls.pollSmartCaTransaction(transaction('a'));
  const duplicate = polls.pollSmartCaTransaction(transaction('a'));
  const second = polls.pollSmartCaTransaction(transaction('b'));
  expect(duplicate).toBe(first);
  expect(second).not.toBe(first);
  await Promise.allSettled([first, duplicate, second]);
  expect(getAccessToken).toHaveBeenCalledTimes(2);
  await expect(polls.pollSmartCaTransaction(transaction('a'))).rejects.toThrow(
    'test outage',
  );
  expect(getAccessToken).toHaveBeenCalledTimes(3);
});
