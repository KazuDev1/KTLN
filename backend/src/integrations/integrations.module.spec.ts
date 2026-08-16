import { CREDIT_SCORING_PORT } from './credit-scoring.port';
import { IntegrationsModule } from './integrations.module';

describe('IntegrationsModule credit-scoring provider selection', () => {
  function providerFactory() {
    const dynamicModule = IntegrationsModule.register();
    const provider = (dynamicModule.providers as unknown as Array<Record<string, unknown>>).find(
      (entry) => entry.provide === CREDIT_SCORING_PORT,
    );
    return provider?.useFactory as (
      config: { get: (key: string) => string },
      development: unknown,
      http: unknown,
    ) => unknown;
  }

  it('selects the explicit development adapter', () => {
    const development = { scoreLoan: jest.fn() };
    const http = { scoreLoan: jest.fn() };

    expect(
      providerFactory()({ get: () => 'development' }, development, http),
    ).toBe(development);
  });

  it('selects the HTTP adapter when the provider is explicit', () => {
    const development = { scoreLoan: jest.fn() };
    const http = { scoreLoan: jest.fn() };

    expect(providerFactory()({ get: () => 'http' }, development, http)).toBe(http);
  });
});
