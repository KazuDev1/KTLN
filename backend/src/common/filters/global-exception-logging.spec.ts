import { HttpException, Logger } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { mongo } from 'mongoose';
import { GlobalExceptionFilter } from './global-exception.filter';

const secret =
  'SYNTHETIC_ONLY_Bearer_eyJhbGci.eyJzdWI.signature_OTP_123456_PIN_654321_CCCD_012345678901_example@example.test_0901234567';

function invoke(exception: unknown) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const request = {
    method: 'POST',
    url: `/api/v1/example/customer-private?token=${secret}`,
    route: { path: '/api/v1/example/:id' },
    headers: { authorization: `Bearer ${secret}` },
    body: { token: secret, objectKey: secret, signedUrl: secret },
  };
  const host = new ExecutionContextHost([request, { status }]);
  new GlobalExceptionFilter().catch(exception, host);
  return { json, status };
}

describe('GlobalExceptionFilter logging allowlist', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['message and stack', () => new Error(secret)],
    [
      'nested cause',
      () => new Error('provider failed', { cause: new Error(secret) }),
    ],
    [
      'provider HTTP payload',
      () =>
        new HttpException(
          { error: secret, message: secret, provider: { response: secret } },
          502,
        ),
    ],
    [
      'OAuth URL',
      () =>
        new Error(
          `https://oauth.example.test/callback?code=${secret}&state=${secret}`,
        ),
    ],
    [
      'Mongo duplicate details',
      () =>
        new mongo.MongoServerError({
          code: 11000,
          message: secret,
          keyValue: { email: secret },
        }),
    ],
    [
      'circular non-Error',
      () => {
        const circular: { secret: string; self?: unknown } = { secret };
        circular.self = circular;
        return circular;
      },
    ],
    ['non-Error string', () => secret],
    ['non-Error null', () => null],
  ])('does not log sensitive input: %s', (_label, createException) => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { json } = invoke(createException());
    const logged = JSON.stringify([...warn.mock.calls, ...error.mock.calls]);
    expect(logged).not.toContain(secret);
    expect(logged).not.toContain('customer-private');
    expect(logged).not.toContain('authorization');
    expect(json).toHaveBeenCalledTimes(1);
  });

  it('preserves response fields even when HTTP message/code are not safe for logs', () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { status, json } = invoke(
      new HttpException({ code: secret, message: [secret] }, 422),
    );
    expect(status).toHaveBeenCalledWith(422);
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: { code: secret, message: [secret], statusCode: 422 },
      timestamp: expect.any(String),
      path: `/api/v1/example/customer-private?token=${secret}`,
    });
  });
});
