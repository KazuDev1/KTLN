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

/**
 * Business boundary for the documented sp769 hash API. A raw signature is not
 * a signed PDF. Keep completion disabled until PDF assembly and trust validation
 * are implemented and the provider's signature encoding/algorithm is confirmed.
 */
@Injectable()
export class VnptSmartCaSigningProvider implements SmartCaSigningProvider {
  readonly environment: 'DEVELOPMENT' | 'PRODUCTION';
  readonly name = 'VNPT_SMART_CA' as const;

  constructor(
    config: ConfigService,
    private readonly client: SmartCaWebApiClient,
  ) {
    this.environment =
      config.get<string>('integrations.smartCaEnvironment') === 'production'
        ? 'PRODUCTION'
        : 'DEVELOPMENT';
  }

  private notConfigured(): never {
    throw new AppException(ErrorCode.SMART_CA_BLOCKED_BY_DOCUMENTATION, {
      details: {
        reason: 'BLOCKED_BY_DOCUMENTATION',
        capability: 'PDF_SIGNATURE_FORMAT_AND_VERIFICATION',
      },
    });
  }

  async checkCertificate(userId: string, requestId: string) {
    const response = await this.client.certificates(userId, requestId);
    const certificates = response.data?.user_certificates;
    if (!Array.isArray(certificates)) {
      throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE, {
        details: { reason: 'VNPT_INVALID_CERTIFICATE_RESPONSE' },
      });
    }
    return {
      provider: this.name,
      environment: this.environment,
      available: certificates.length > 0,
      // No certificate subject, raw certificate or identity leaves the backend.
      certificates: certificates.map((certificate) => ({
        serialNumber: certificate.serial_number,
        validFrom: certificate.cert_valid_from ?? null,
        validTo: certificate.cert_valid_to ?? null,
      })),
      signingReadiness: 'BLOCKED_BY_DOCUMENTATION',
      blocker: 'PDF_SIGNATURE_FORMAT_AND_VERIFICATION',
    };
  }

  async createSigningTransaction(
    input: SmartCaSigningTransactionInput,
  ): Promise<SmartCaSigningTransactionResult> {
    void input;
    await this.client.connectivity();
    this.notConfigured();
  }

  getSigningTransaction(
    providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult> {
    void providerTransactionId;
    return Promise.reject(
      new AppException(ErrorCode.SMART_CA_BLOCKED_BY_DOCUMENTATION, {
        details: {
          reason: 'BLOCKED_BY_DOCUMENTATION',
          capability: 'PDF_SIGNATURE_FORMAT_AND_VERIFICATION',
        },
      }),
    );
  }

  confirmSigningTransaction(
    providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult> {
    return this.getSigningTransaction(providerTransactionId);
  }
}
