import { ArgumentsHost, HttpException, Logger } from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter SmartCA OAuth URL privacy', () => {
  afterEach(() => jest.restoreAllMocks());

  function context(url: string) {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', url }),
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;
    return { host, json };
  }

  it.each(['launch', 'callback'])(
    'excludes code and state from %s error logs and responses',
    (route) => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const path = `/api/v1/integrations/smart-ca/oauth/${route}`;
      const { host, json } = context(
        `${path}?code=unit-test-oauth-code&state=unit-test-oauth-state`,
      );

      new GlobalExceptionFilter().catch(
        new HttpException('Invalid request', 400),
        host,
      );

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(`[GET ${path}]`),
      );
      const logged = JSON.stringify(warn.mock.calls);
      expect(logged).not.toContain('unit-test-oauth-code');
      expect(logged).not.toContain('unit-test-oauth-state');
      expect(json).toHaveBeenCalledWith(expect.objectContaining({ path }));
    },
  );

  it('also excludes OAuth parameters when logging unexpected errors', () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const path = '/api/v1/integrations/smart-ca/oauth/callback';
    const { host, json } = context(`${path}?code=unit-test-oauth-code`);

    new GlobalExceptionFilter().catch(new Error('Unexpected failure'), host);

    expect(JSON.stringify(error.mock.calls)).not.toContain(
      'unit-test-oauth-code',
    );
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ path }));
  });

  it('preserves the URL behavior of unrelated routes', () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const path = '/api/v1/borrower/loans?page=2';
    const { host, json } = context(path);

    new GlobalExceptionFilter().catch(
      new HttpException('Invalid request', 400),
      host,
    );

    expect(json).toHaveBeenCalledWith(expect.objectContaining({ path }));
  });
});
