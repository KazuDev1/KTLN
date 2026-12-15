import { ConfigService } from '@nestjs/config';
import { SmartCaWebApiClient } from './smart-ca-web-api.client';
import { VnptSmartCaSigningProvider } from './smart-ca-signing.provider';
import { SmartCaHttpClient } from './smart-ca-http.client';
import { SmartCaAccountService } from '@modules/smart-ca/smart-ca-account.service';

const configuration = (extra: Record<string, unknown> = {}) =>
  new ConfigService({
    app: { environment: 'test' },
    integrations: {
      smartCaEnabled: true,
      smartCaClientId: 'test-client',
      smartCaClientSecret: 'test-secret',
      ...extra,
    },
  });
const token = {
  access_token: 'private-token',
  token_type: 'bearer',
  expires_in: 300,
};
const response = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });

describe('SmartCA documented sp769 sandbox client', () => {
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is disabled by default and refuses production or credential exfiltration URLs', async () => {
    const disabled = new SmartCaWebApiClient(
      configuration({ smartCaEnabled: false }),
    );
    await expect(disabled.connectivity()).rejects.toMatchObject({
      code: 'SMART_CA_NOT_CONFIGURED',
    });
    expect(
      () =>
        new SmartCaWebApiClient(
          configuration({ smartCaEnvironment: 'production' }),
        ),
    ).toThrow('production');
    expect(
      () =>
        new SmartCaWebApiClient(
          configuration({ smartCaBaseUrl: 'https://attacker.example' }),
        ),
    ).toThrow('sandbox');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('coalesces concurrent token requests and caches until expiry', async () => {
    fetchMock.mockResolvedValue(response(token));
    const client = new SmartCaWebApiClient(configuration());
    await Promise.all([
      client.connectivity(),
      client.connectivity(),
      client.connectivity(),
    ]);
    await client.connectivity();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://rmgateway-mobile.vnptit.vn/auth/token');
    const body = new URLSearchParams(init.body as string);
    expect(body.get('grant_type')).toBe('client_credentials');
    expect(body.get('scope')).toBe('sign');
    expect(init.redirect).toBe('error');
  });

  it('renews an expired token rather than reusing it', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(response({ ...token, expires_in: 1 })),
    );
    const client = new SmartCaWebApiClient(configuration());
    await client.connectivity();
    await client.connectivity();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports provider expiry without exposing token and supports explicit reacquisition', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(response(token)));
    const client = new SmartCaWebApiClient(configuration());
    const first = await client.connectivity();
    expect(first.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(JSON.stringify(first)).not.toContain('private-token');
    await client.connectivity();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    client.invalidateAccessToken();
    await client.connectivity();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('recovers once from authentication failure on a read request with a new token', async () => {
    fetchMock
      .mockResolvedValueOnce(response(token))
      .mockResolvedValueOnce(response({}, 401))
      .mockResolvedValueOnce(response(token))
      .mockResolvedValueOnce(
        response({ status_code: 200, data: { user_certificates: [] } }),
      );
    await new SmartCaWebApiClient(configuration()).certificates(
      '123456789012',
      'request-1',
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const [renewalUrl] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(renewalUrl).toBe('https://rmgateway-mobile.vnptit.vn/auth/token');
  });

  it('lists only valid credentials and does not expose the access token', async () => {
    const oauth = {
      getAccessToken: jest.fn().mockResolvedValue('private-token'),
    };
    const http = {
      postJson: jest
        .fn()
        .mockResolvedValueOnce({ code: 0, content: ['credential-1'] })
        .mockResolvedValueOnce({
          code: 0,
          content: {
            key: { status: 'ENABLED', alg: ['RSA'], len: 2048 },
            cert: {
              status: 'VALID',
              serialNumber: 'serial-1',
              subjectDN: 'CN=Borrower',
              issuerDN: 'CN=VNPT',
              validFrom: '2025-01-01T00:00:00Z',
              validTo: '20990101000000Z',
            },
          },
        }),
    };
    const account = new SmartCaAccountService(oauth as any, http as any);

    await expect(account.listValidCredentials('user-1')).resolves.toEqual([
      expect.objectContaining({
        credentialId: 'credential-1',
        certificate: expect.objectContaining({ status: 'VALID' }),
        key: expect.objectContaining({ status: 'ENABLED' }),
      }),
    ]);
    expect(http.postJson).toHaveBeenNthCalledWith(
      1,
      '/csc/credentials/list',
      {},
      'private-token',
    );
    expect(http.postJson).toHaveBeenNthCalledWith(
      2,
      '/csc/credentials/info',
      expect.objectContaining({ credentialId: 'credential-1' }),
      'private-token',
    );
  });

  it('does not retry ambiguous sign timeout or expose secrets in errors', async () => {
    fetchMock
      .mockResolvedValueOnce(response(token))
      .mockRejectedValueOnce(new Error('test-secret private-token'));
    const client = new SmartCaWebApiClient(configuration());
    try {
      await client.signHash({
        userId: '123',
        transactionId: 'request-1',
        documentId: 'contract-1',
        serialNumber: 'serial',
        hash: 'a'.repeat(64),
      });
      throw new Error('expected failure');
    } catch (error: unknown) {
      expect(String(error)).not.toContain('test-secret');
      expect(String(error)).not.toContain('private-token');
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not treat raw signatures in a provider response as a signed contract', async () => {
    fetchMock.mockResolvedValueOnce(
      response({
        code: 0,
        content: {
          tranId: 'transaction-1',
          signatures: [{ doc_id: 'contract-1', signature_value: 'raw' }],
          status: 'SIGNED',
        },
      }),
    );
    const smartCaConfig = configuration({
      smartCaResourceBaseUrl: 'https://rmgateway.vnptit.vn/sca/sp769',
    });
    const provider = new VnptSmartCaSigningProvider(
      smartCaConfig,
      new SmartCaHttpClient(smartCaConfig),
    );
    const result = await provider.createSigningTransaction({
      action: 'LOAN_APPLICATION_SIGN',
      borrowerId: 'b',
      loanId: 'l',
      contractId: 'c',
      contractVersion: 1,
      contractHash: 'a'.repeat(64),
      accessToken: 'private-token',
      credentialId: 'credential-1',
      refTranId: 'reference-1',
      documents: [{ name: 'contract.pdf', dataBase64: 'JVBERi0xLjQ=' }],
    });
    expect(result.status).toBe('PENDING_USER_CONFIRMATION');
    expect(result).not.toHaveProperty('signedDocumentBase64');
    expect(result).not.toHaveProperty('signatureValueReference', 'raw');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://rmgateway.vnptit.vn/sca/sp769/csc/signature/sign',
    );
    expect(new Headers(init.headers).get('Authorization')).toBe(
      'Bearer private-token',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries read operations once on 503', async () => {
    fetchMock
      .mockResolvedValueOnce(response(token))
      .mockResolvedValueOnce(response({}, 503))
      .mockResolvedValueOnce(response({ status_code: 200, data: {} }));
    await new SmartCaWebApiClient(configuration()).transactionStatus('t');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('sends the documented sign hash request and leaves accepted requests unconfirmed', async () => {
    fetchMock.mockResolvedValueOnce(response(token)).mockResolvedValueOnce(
      response({
        status_code: 200,
        message: 'sig_wait_for_user_confirm',
        data: { transaction_id: 'request-1', tran_code: 'provider-code' },
      }),
    );
    const client = new SmartCaWebApiClient(configuration());
    const result = await client.signHash({
      userId: '123456789012',
      transactionId: 'request-1',
      documentId: 'contract-1',
      serialNumber: 'serial',
      hash: 'a'.repeat(64),
    });
    expect(result.data?.transaction_id).toBe('request-1');
    expect(result).not.toHaveProperty('status', 'SIGNED');
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe(
      'https://rmgateway.vnptit.vn/sca/sp769/v1/signatures/sign',
    );
    expect(JSON.parse(init.body as string) as unknown).toMatchObject({
      transaction_id: 'request-1',
      user_id: '123456789012',
      serial_number: 'serial',
      sign_files: [
        {
          doc_id: 'contract-1',
          file_type: 'pdf',
          sign_type: 'hash',
          data_to_be_signed: 'a'.repeat(64),
        },
      ],
    });
  });

  it('fails closed on provider refusal and malformed responses', async () => {
    fetchMock
      .mockResolvedValueOnce(response(token))
      .mockResolvedValueOnce(
        response({ status_code: 403, message: 'private-token' }),
      );
    await expect(
      new SmartCaWebApiClient(configuration()).transactionStatus('t'),
    ).rejects.toMatchObject({ code: 'SMART_CA_PROVIDER_UNAVAILABLE' });
    fetchMock.mockResolvedValueOnce(
      response({ access_token: 'private-token' }),
    );
    await expect(
      new SmartCaWebApiClient(configuration()).connectivity(),
    ).rejects.toMatchObject({ code: 'SMART_CA_PROVIDER_UNAVAILABLE' });
  });
});
