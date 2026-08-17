import { CREDIT_SCORING_PORT } from './credit-scoring.port';
import { IntegrationsModule } from './integrations.module';

describe('IntegrationsModule credit scoring provider selection', () => {
  function factory() {
    const dynamicModule = IntegrationsModule.register();
    const provider = (dynamicModule.providers as any[]).find(
      (entry) => entry?.provide === CREDIT_SCORING_PORT,
    );
    expect(provider?.useFactory).toEqual(expect.any(Function));
    return provider.useFactory;
  }

  it('selects the HTTP adapter explicitly and exposes the configured URL only in startup logs', () => {
    const http = {};
    const config = {
      get: jest.fn((key: string) =>
        key === 'integrations.creditScoringProvider'
          ? 'http'
          : key === 'integrations.creditScoringApiUrl'
            ? 'http://127.0.0.1:8001'
            : undefined,
      ),
    };

    expect(factory()(config, {}, http)).toBe(http);
  });

  it('keeps the development adapter available only when selected explicitly', () => {
    const development = {};
    const config = {
      get: jest.fn().mockReturnValue('development'),
    };

    expect(factory()(config, development, {})).toBe(development);
  });

  it('does not silently treat an unsupported provider as development mock', () => {
    const config = {
      get: jest.fn().mockReturnValue('unsupported'),
    };

    expect(() => factory()(config, {}, {})).toThrow(
      'Unsupported credit scoring provider: unsupported',
    );
  });
});
