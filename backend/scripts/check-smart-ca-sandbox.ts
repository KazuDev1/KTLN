import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { appConfig, integrationsConfig } from '../src/config/app.config';
import { validateEnv } from '../src/config/env.validation';
import { AppException } from '../src/common/exceptions/app.exception';
import { SmartCaWebApiClient } from '../src/integrations/smart-ca-web-api.client';
import { backendEnvPath, loadBackendEnvironment } from './lib/load-backend-env';

loadBackendEnvironment();

@Module({})
class SandboxDiagnosticsModule {}

async function main() {
  for (const url of [
    'https://rmgateway-mobile.vnptit.vn/auth/token',
    'https://rmgateway.vnptit.vn/sca/sp769/v1/credentials/get_certificate',
  ]) {
    try {
      // Unauthenticated GET proves HTTPS only. No sign request is made.
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
      console.info(
        JSON.stringify({
          status: 'REAL_SANDBOX_PASS',
          check: 'HTTPS_ONLY',
          endpoint: url,
          httpStatus: response.status,
        }),
      );
      await response.body?.cancel();
    } catch {
      console.info(
        JSON.stringify({
          status: 'REAL_SANDBOX_FAIL',
          check: 'HTTPS_ONLY',
          endpoint: url,
        }),
      );
    }
  }
  const app = await NestFactory.createApplicationContext(
    {
      module: SandboxDiagnosticsModule,
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          isGlobal: true,
          load: [appConfig, integrationsConfig],
          validate: validateEnv,
        }),
      ],
      providers: [SmartCaWebApiClient],
    },
    { logger: false, abortOnError: false },
  );
  try {
    const config = app.get(ConfigService);
    const client = app.get(SmartCaWebApiClient);
    const missing = ['SMART_CA_CLIENT_ID', 'SMART_CA_CLIENT_SECRET'].filter(
      (key) => !process.env[key]?.trim(),
    );
    console.info(
      JSON.stringify({
        check: 'NEST_CONFIG_INJECTION',
        envFile: backendEnvPath,
        enabled: config.get('integrations.smartCaEnabled'),
        provider: config.get('integrations.smartCaProvider'),
        clientIdPresent: !!config.get('integrations.smartCaClientId'),
        clientSecretPresent: !!config.get('integrations.smartCaClientSecret'),
        processEnvironmentTakesPrecedence: true,
      }),
    );
    if (missing.length) {
      console.info(
        JSON.stringify({
          status: 'BLOCKED_BY_CREDENTIALS',
          missing,
          file: backendEnvPath,
        }),
      );
      process.exitCode = 2;
      return;
    }
    if (
      config.get('integrations.smartCaEnabled') !== true ||
      config.get('integrations.smartCaProvider') !== 'vnpt'
    ) {
      console.info(
        JSON.stringify({
          status: 'BLOCKED_BY_CONFIGURATION',
          required: ['SMART_CA_ENABLED=true', 'SMART_CA_PROVIDER=vnpt'],
        }),
      );
      process.exitCode = 2;
      return;
    }
    const originalFetch = globalThis.fetch;
    let tokenRequests = 0;
    globalThis.fetch = (input, init) => {
      if (String(input) === 'https://rmgateway-mobile.vnptit.vn/auth/token')
        tokenRequests++;
      return originalFetch(input, init);
    };
    try {
      const first = await client.connectivity();
      const firstCount = tokenRequests;
      await client.connectivity();
      const cached = tokenRequests === firstCount && firstCount === 1;
      console.info(
        JSON.stringify({
          status: cached ? 'REAL_SANDBOX_PASS' : 'REAL_SANDBOX_FAIL',
          check: 'TOKEN_AND_CACHE',
          expiresAt: first.expiresAt.toISOString(),
          tokenRequests,
        }),
      );
      client.invalidateAccessToken();
      const renewed = await client.connectivity();
      const reacquired = tokenRequests === firstCount + 1;
      console.info(
        JSON.stringify({
          status: reacquired ? 'REAL_SANDBOX_PASS' : 'REAL_SANDBOX_FAIL',
          check: 'TOKEN_REACQUISITION',
          expiresAt: renewed.expiresAt.toISOString(),
          tokenRequests,
        }),
      );
      if (!cached || !reacquired) process.exitCode = 1;
      const testUserId = process.env.SMART_CA_TEST_USER_ID;
      if (!testUserId)
        console.info(
          JSON.stringify({
            status: 'BLOCKED_BY_TEST_ACCOUNT',
            check: 'CERTIFICATE_LOOKUP',
            missing: 'SMART_CA_TEST_USER_ID',
          }),
        );
      else {
        const certificate = await client.certificates(testUserId, randomUUID());
        const list = certificate.data?.user_certificates;
        if (!Array.isArray(list))
          throw new Error('Invalid certificate envelope');
        console.info(
          JSON.stringify({
            status: 'REAL_SANDBOX_PASS',
            check: 'CERTIFICATE_LOOKUP',
            certificateCount: list.length,
            signingReadiness: 'NOT_VERIFIED',
          }),
        );
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const missing = ['SMART_CA_CLIENT_ID', 'SMART_CA_CLIENT_SECRET'].filter(
    (key) => !process.env[key]?.trim(),
  );
  if (missing.length) {
    console.error(
      JSON.stringify({
        status: 'BLOCKED_BY_CREDENTIALS',
        missing,
        file: backendEnvPath,
      }),
    );
    process.exitCode = 2;
    return;
  }
  const details =
    error instanceof AppException
      ? (error.getResponse() as Record<string, unknown>)
      : {};
  console.error(
    JSON.stringify({
      status: 'REAL_SANDBOX_FAIL',
      check: 'CONFIGURATION_OR_AUTHENTICATED_API',
      reason:
        typeof details.reason === 'string'
          ? details.reason
          : 'CONFIGURATION_OR_RESPONSE_INVALID',
      providerStatus:
        typeof details.providerStatus === 'number'
          ? details.providerStatus
          : undefined,
    }),
  );
  process.exitCode = 1;
});
