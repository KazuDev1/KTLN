import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

export interface SmartCaCertificate {
  cert_id: string;
  serial_number: string;
  cert_data: string;
  cert_subject?: string;
  cert_valid_from?: string;
  cert_valid_to?: string;
}

export interface SmartCaApiResponse {
  status_code: number;
  data?: {
    transaction_id?: string;
    tran_code?: string;
    user_certificates?: SmartCaCertificate[];
    signatures?: { doc_id: string; signature_value: string }[];
  };
}

/** sp769 v4.1 + project Postman collections. Never returns a business SIGNED status. */
@Injectable()
export class SmartCaWebApiClient {
  private readonly enabled: boolean;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly baseUrl: string;
  private readonly tokenUrl: string;
  private token?: {
    value: string;
    expiresAt: number;
    providerExpiresAt: number;
  };
  private tokenRequest?: Promise<string>;

  constructor(config: ConfigService) {
    this.enabled = config.get<boolean>('integrations.smartCaEnabled') === true;
    this.clientId = config.get<string>('integrations.smartCaClientId') ?? '';
    this.clientSecret =
      config.get<string>('integrations.smartCaClientSecret') ?? '';
    this.baseUrl =
      config.get<string>('integrations.smartCaBaseUrl') ??
      'https://rmgateway.vnptit.vn/sca/sp769';
    this.tokenUrl =
      config.get<string>('integrations.smartCaTokenUrl') ??
      'https://rmgateway-mobile.vnptit.vn/auth/token';
    if (this.enabled) {
      if (
        config.get<string>('app.environment') === 'production' ||
        config.get<string>('integrations.smartCaEnvironment') === 'production'
      ) {
        throw new Error(
          'SmartCA sandbox integration cannot be enabled in production',
        );
      }
      if (!this.clientId || !this.clientSecret) {
        throw new Error(
          'SMART_CA_CLIENT_ID and SMART_CA_CLIENT_SECRET are required',
        );
      }
      // Restrict credentials to the documented sandbox hosts, including exact paths.
      if (
        this.baseUrl !== 'https://rmgateway.vnptit.vn/sca/sp769' ||
        this.tokenUrl !== 'https://rmgateway-mobile.vnptit.vn/auth/token'
      ) {
        throw new Error(
          'SmartCA URLs must match the documented sandbox API profile',
        );
      }
    }
  }

  private assertEnabled() {
    if (!this.enabled)
      throw new AppException(ErrorCode.SMART_CA_NOT_CONFIGURED);
  }

  private failure(reason: string, status?: number): AppException {
    return new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE, {
      details: {
        reason,
        ...(status === undefined ? {} : { providerStatus: status }),
      },
    });
  }

  private async request(
    url: string,
    body: string,
    contentType: string,
    token?: string,
  ): Promise<unknown> {
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: {
          'Content-Type': contentType,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body,
      });
      if (!response.ok) throw this.failure('VNPT_HTTP_ERROR', response.status);
      return (await response.json()) as unknown;
    } catch (error: unknown) {
      if (error instanceof AppException) throw error;
      // Do not attach fetch errors or provider messages: they may contain credentials/PII.
      throw this.failure('VNPT_TRANSPORT_OR_RESPONSE_ERROR');
    }
  }

  async accessToken(): Promise<string> {
    this.assertEnabled();
    if (this.token && this.token.expiresAt > Date.now())
      return this.token.value;
    if (this.tokenRequest) return this.tokenRequest;
    this.tokenRequest = this.acquireToken();
    try {
      return await this.tokenRequest;
    } finally {
      this.tokenRequest = undefined;
    }
  }

  private async acquireToken(): Promise<string> {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'sign',
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });
    const result = await this.request(
      this.tokenUrl,
      body.toString(),
      'application/x-www-form-urlencoded',
    );
    if (!result || typeof result !== 'object')
      throw this.failure('VNPT_INVALID_TOKEN_RESPONSE');
    const value = result as Record<string, unknown>;
    if (
      typeof value.access_token !== 'string' ||
      !value.access_token ||
      typeof value.expires_in !== 'number' ||
      !Number.isFinite(value.expires_in) ||
      value.expires_in <= 0 ||
      typeof value.token_type !== 'string' ||
      value.token_type.toLowerCase() !== 'bearer'
    ) {
      throw this.failure('VNPT_INVALID_TOKEN_RESPONSE');
    }
    this.token = {
      value: value.access_token,
      expiresAt: Date.now() + Math.max(0, value.expires_in - 30) * 1000,
      providerExpiresAt: Date.now() + value.expires_in * 1000,
    };
    return this.token.value;
  }

  async connectivity(): Promise<{ authenticated: true; expiresAt: Date }> {
    await this.accessToken();
    return {
      authenticated: true,
      expiresAt: new Date(this.token!.providerExpiresAt),
    };
  }

  /** client_credentials reacquires a token; no undocumented OAuth refresh grant. */
  invalidateAccessToken(): void {
    this.token = undefined;
  }

  private async api(
    path: string,
    body: Record<string, unknown>,
    readOnly: boolean,
  ): Promise<SmartCaApiResponse> {
    this.assertEnabled();
    // Only read operations may be repeated. Never retry sign after an ambiguous timeout.
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await this.request(
          `${this.baseUrl}${path}`,
          JSON.stringify(body),
          'application/json',
          await this.accessToken(),
        );
        if (
          !result ||
          typeof result !== 'object' ||
          typeof (result as Record<string, unknown>).status_code !== 'number'
        ) {
          throw this.failure('VNPT_INVALID_API_RESPONSE');
        }
        const response = result as SmartCaApiResponse;
        if (response.status_code !== 200)
          throw this.failure('VNPT_API_ERROR', response.status_code);
        return response;
      } catch (error: unknown) {
        const status =
          error instanceof AppException
            ? (error.getResponse() as Record<string, unknown>).providerStatus
            : undefined;
        if (
          readOnly &&
          attempt === 0 &&
          (status === 401 || status === 502 || status === 503 || status === 504)
        ) {
          if (status === 401) this.invalidateAccessToken();
          continue;
        }
        throw error;
      }
    }
  }

  certificates(
    userId: string,
    transactionId: string,
  ): Promise<SmartCaApiResponse> {
    return this.api(
      '/v1/credentials/get_certificate',
      {
        sp_id: this.clientId,
        sp_password: this.clientSecret,
        user_id: userId,
        serial_number: '',
        transaction_id: transactionId,
      },
      true,
    );
  }

  /** Low-level hash API only. Caller must prepare the signing hash and persist request ID before sending. */
  signHash(input: {
    userId: string;
    transactionId: string;
    documentId: string;
    hash: string;
    serialNumber: string;
  }): Promise<SmartCaApiResponse> {
    if (!/^[a-fA-F0-9]{64}$/.test(input.hash))
      throw this.failure('INVALID_SHA256_HASH');
    return this.api(
      '/v1/signatures/sign',
      {
        sp_id: this.clientId,
        sp_password: this.clientSecret,
        user_id: input.userId,
        transaction_id: input.transactionId,
        transaction_desc: input.documentId,
        serial_number: input.serialNumber,
        sign_files: [
          {
            doc_id: input.documentId,
            file_type: 'pdf',
            sign_type: 'hash',
            data_to_be_signed: input.hash,
          },
        ],
      },
      false,
    );
  }

  transactionStatus(transactionId: string): Promise<SmartCaApiResponse> {
    if (!transactionId || transactionId.length > 200)
      throw this.failure('INVALID_TRANSACTION_ID');
    return this.api(
      `/v1/signatures/sign/${encodeURIComponent(transactionId)}/status`,
      {},
      true,
    );
  }
}
