import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { SmartCaWebApiClient } from './smart-ca-web-api.client';
import type {
  SmartCaSigningProvider,
  SmartCaSigningTransactionInput,
  SmartCaSigningTransactionResult,
} from './integration.types';
import { SmartCaHttpClient, SmartCaHttpError } from './smart-ca-http.client';
import {
  mapSmartCaProviderError,
  mapSmartCaTransactionStatus,
} from './smart-ca-response.mapper';

type SmartCaEnvelope<T> = {
  code?: number;
  codeDesc?: string | null;
  message?: string | null;
  content?: T;
};

interface SignResponseContent {
  tranId?: string;
}

interface TransactionDocument {
  name?: string;
  sig?: string | null;
  dataSigned?: string | null;
  url?: string | null;
}

interface TransactionInfoContent {
  tranId?: string;
  refTranId?: string;
  credentialId?: string;
  tranStatus?: number | string;
  tranStatusDesc?: string;
  reqTime?: string;
  signTime?: string;
  signedAt?: string;
  documents?: TransactionDocument[];
  cert?: {
    serialNumber?: string;
    subjectDN?: string;
    issuerDN?: string;
  };
}

@Injectable()
export class VnptSmartCaSigningProvider implements SmartCaSigningProvider {
  readonly environment: 'DEVELOPMENT' | 'PRODUCTION';
  readonly name = 'VNPT_SMART_CA' as const;

  constructor(
    private readonly config: ConfigService,
    private readonly http: SmartCaHttpClient,
  ) {
    this.environment =
      config.get<string>('integrations.smartCaEnvironment') === 'production'
        ? 'PRODUCTION'
        : 'DEVELOPMENT';
  }

  async createSigningTransaction(
    input: SmartCaSigningTransactionInput,
  ): Promise<SmartCaSigningTransactionResult> {
    if (
      !input.accessToken ||
      !input.credentialId ||
      !input.refTranId ||
      !input.documents?.length ||
      input.documents.length > 10
    ) {
      throw new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
    }
    try {
      const body: Record<string, unknown> = {
        credentialId: input.credentialId,
        datas: input.documents,
        description: input.description ?? 'Ký hồ sơ đề nghị vay',
        refTranId: input.refTranId,
      };
      if (input.notifyUrl) body.notifyUrl = input.notifyUrl;
      const response = await this.http.postJson<
        SmartCaEnvelope<SignResponseContent>
      >('/csc/signature/sign', body, input.accessToken, {
        correlationId: input.refTranId,
      });
      const content = this.unwrap(response);
      if (!content.tranId) throw new SmartCaHttpError('INVALID_RESPONSE');
      const now = new Date();
      return {
        certificateEnvironment: this.environment,
        certificateStatus: null,
        credentialId: input.credentialId,
        environment: this.environment,
        expiresAt: new Date(now.getTime() + this.transactionTimeoutMs()),
        provider: this.name,
        providerStatus: 4000,
        providerStatusDescription: 'WAITING_FOR_SIGNER_CONFIRM',
        providerTransactionId: content.tranId,
        signedAt: null,
        status: 'PENDING_USER_CONFIRMATION',
      };
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw mapSmartCaProviderError(error);
    }
  }

  async getSigningTransaction(
    providerTransactionId: string,
    accessToken?: string,
  ): Promise<SmartCaSigningTransactionResult> {
    if (!accessToken) {
      throw new AppException(ErrorCode.SMART_CA_CONNECTION_REQUIRED);
    }
    try {
      const response = await this.http.postJson<
        SmartCaEnvelope<TransactionInfoContent>
      >(
        '/csc/credentials/gettraninfo',
        { tranId: providerTransactionId },
        accessToken,
        { correlationId: providerTransactionId },
      );
      const content = this.unwrap(response);
      if (content.tranId && content.tranId !== providerTransactionId) {
        throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
      }
      const status = mapSmartCaTransactionStatus(
        content.tranStatus,
        content.tranStatusDesc,
      );
      const document = content.documents?.[0];
      const signedAt = this.parseDate(content.signedAt ?? content.signTime);
      return {
        certificateEnvironment: this.environment,
        certificateIssuer: content.cert?.issuerDN ?? null,
        certificateSerial: content.cert?.serialNumber ?? null,
        certificateStatus: status === 'SIGNED' ? 'PROVIDER_ISSUED' : null,
        certificateSubject: content.cert?.subjectDN ?? null,
        credentialId: content.credentialId ?? null,
        environment: this.environment,
        expiresAt:
          status === 'EXPIRED'
            ? new Date()
            : new Date(Date.now() + this.transactionTimeoutMs()),
        provider: this.name,
        providerStatus:
          typeof content.tranStatus === 'number'
            ? content.tranStatus
            : Number(content.tranStatus) || null,
        providerStatusDescription: content.tranStatusDesc ?? null,
        providerTransactionId,
        refTranId: content.refTranId ?? null,
        signatureValueReference:
          document?.url ??
          (status === 'SIGNED' ? `smartca:${providerTransactionId}` : null),
        signedAt: signedAt ?? (status === 'SIGNED' ? new Date() : null),
        signedDocumentBase64: document?.dataSigned ?? null,
        signedDocumentUrl: document?.url ?? null,
        signedDocumentSignaturePresent: Boolean(document?.sig),
        status,
      };
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw mapSmartCaProviderError(error);
    }
  }

  async confirmSigningTransaction(): Promise<SmartCaSigningTransactionResult> {
    throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
  }

  private unwrap<T>(response: SmartCaEnvelope<T>): T {
    if (!response || typeof response !== 'object') {
      throw new SmartCaHttpError('INVALID_RESPONSE');
    }
    if (response.code !== 0 || response.content === undefined) {
      throw new SmartCaHttpError(
        'HTTP',
        400,
        response.code,
        response.codeDesc ?? undefined,
      );
    }
    return response.content;
  }

  private parseDate(value?: string): Date | null {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private transactionTimeoutMs(): number {
    return this.config.get<number>(
      'integrations.smartCaTransactionTimeoutMs',
      300_000,
    );
  }
}
