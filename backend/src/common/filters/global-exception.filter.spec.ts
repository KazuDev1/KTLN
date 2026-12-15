import { ArgumentsHost, HttpException, Logger } from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';
import { Error as MongooseError, mongo } from 'mongoose';
import { ErrorCatalog, ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';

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
    return { host, json, status };
  }

  it.each([
    {
      exception: new mongo.MongoServerError({
        code: 11000,
        message: 'private duplicate value',
      }),
      statusCode: 409,
      code: 'DUPLICATE_RESOURCE',
      message: 'A resource with the same unique value already exists',
    },
    {
      exception: new MongooseError.CastError(
        'ObjectId',
        'private identifier',
        'id',
      ),
      statusCode: 400,
      code: 'INVALID_ID',
      message: 'The supplied identifier is invalid',
    },
    {
      exception: new MongooseError.ValidationError(),
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'The supplied data is invalid',
    },
    {
      exception: new mongo.MongoServerError({
        code: 123,
        message: 'private database failure',
      }),
      statusCode: 500,
      code: ErrorCatalog.INTERNAL_SERVER_ERROR.code,
      message: ErrorCatalog.INTERNAL_SERVER_ERROR.message,
    },
  ])(
    'preserves the $code response mapping',
    ({ exception, statusCode, code, message }) => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const { host, json, status } = context('/api/v1/example');
      new GlobalExceptionFilter().catch(exception, host);
      expect(status).toHaveBeenCalledWith(statusCode);
      expect(json).toHaveBeenCalledWith({
        success: false,
        error: { code, message, statusCode },
        timestamp: expect.any(String) as unknown,
        path: '/api/v1/example',
      });
      expect(JSON.stringify(json.mock.calls)).not.toContain('private');
    },
  );

  it('preserves application error codes, messages and status', () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const exception = new AppException(ErrorCode.INVALID_PHONE_NUMBER, {
      message: 'Existing message',
    });
    const { host, json, status } = context('/api/v1/example');
    new GlobalExceptionFilter().catch(exception, host);
    expect(status).toHaveBeenCalledWith(exception.getStatus());
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: {
          code: exception.code,
          message: 'Existing message',
          statusCode: exception.getStatus(),
        },
      }),
    );
  });

  it('preserves HTTP validation message arrays', () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { host, json } = context('/api/v1/example');
    new GlobalExceptionFilter().catch(
      new HttpException(
        { code: 'EXISTING_CODE', message: ['first', 'second'] },
        400,
      ),
      host,
    );
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: {
          code: 'EXISTING_CODE',
          message: ['first', 'second'],
          statusCode: 400,
        },
      }),
    );
  });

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

      expect(warn).toHaveBeenCalledWith({
        event: 'http.request_rejected',
        code: expect.any(String),
        status: 400,
      });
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
