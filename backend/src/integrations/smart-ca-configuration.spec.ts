import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { integrationsConfig } from '../config/app.config';
import { SmartCaWebApiClient } from './smart-ca-web-api.client';

describe('SmartCA NestJS environment injection', () => {
  it('maps the exact SMART_CA variables through the real configuration factory', async () => {
    const fixtures = {
      SMART_CA_ENABLED: 'true',
      SMART_CA_PROVIDER: 'vnpt',
      SMART_CA_ENVIRONMENT: 'development',
      SMART_CA_CLIENT_ID: 'unit-test-client',
      SMART_CA_CLIENT_SECRET: 'unit-test-secret',
      SMART_CA_BASE_URL: 'https://rmgateway.vnptit.vn/sca/sp769',
      SMART_CA_TOKEN_URL: 'https://rmgateway-mobile.vnptit.vn/auth/token',
    };
    const previous = Object.fromEntries(
      Object.keys(fixtures).map((key) => [key, process.env[key]]),
    );
    Object.assign(process.env, fixtures);
    try {
      const module = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            ignoreEnvFile: true,
            load: [integrationsConfig],
          }),
        ],
        providers: [SmartCaWebApiClient],
      }).compile();
      try {
        const config = module.get(ConfigService);
        expect(config.get<boolean>('integrations.smartCaEnabled')).toBe(true);
        expect(config.get<string>('integrations.smartCaProvider')).toBe('vnpt');
        expect(config.get<string>('integrations.smartCaClientId')).toBe(
          fixtures.SMART_CA_CLIENT_ID,
        );
        expect(config.get<string>('integrations.smartCaClientSecret')).toBe(
          fixtures.SMART_CA_CLIENT_SECRET,
        );
        expect(module.get(SmartCaWebApiClient)).toBeInstanceOf(
          SmartCaWebApiClient,
        );
      } finally {
        await module.close();
      }
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
