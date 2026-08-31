import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import type {
  SmartCaSigningProvider,
  SmartCaSigningTransactionInput,
  SmartCaSigningTransactionResult,
} from './integration.types';

/**
 * Placeholder for the real VNPT SmartCA integration.
 *
 * Public VNPT material available to this project does not define a complete
 * backend HTTP contract (URL, authentication, request and result mapping),
 * so this adapter intentionally fails closed instead of inventing one.
 */
@Injectable()
export class VnptSmartCaSigningProvider implements SmartCaSigningProvider {
  readonly environment: 'DEVELOPMENT' | 'PRODUCTION';
  readonly name = 'VNPT_SMART_CA' as const;

  constructor(config: ConfigService) {
    this.environment =
      config.get<string>('integrations.smartCaEnvironment') === 'production'
        ? 'PRODUCTION'
        : 'DEVELOPMENT';
  }

  private notConfigured(): never {
    throw new AppException(ErrorCode.SMART_CA_NOT_CONFIGURED);
  }

  async createSigningTransaction(
    _input: SmartCaSigningTransactionInput,
  ): Promise<SmartCaSigningTransactionResult> {
    this.notConfigured();
  }

  async getSigningTransaction(
    _providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult> {
    this.notConfigured();
  }

  async confirmSigningTransaction(
    _providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult> {
    this.notConfigured();
  }
}
