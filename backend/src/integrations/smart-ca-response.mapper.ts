import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { SmartCaTransactionStatus } from './integration.types';
import { SmartCaHttpError } from './smart-ca-http.client';

const STATUS_BY_CODE: Record<number, SmartCaTransactionStatus> = {
  1: 'SIGNED',
  4000: 'PENDING_USER_CONFIRMATION',
  4001: 'EXPIRED',
  4002: 'CANCELLED',
  4003: 'FAILED',
  4004: 'FAILED',
};

const STATUS_BY_DESCRIPTION: Record<string, SmartCaTransactionStatus> = {
  AUTHORIZE_KEY_FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
  SIGNED: 'SIGNED',
  SIGNER_REJECTED: 'CANCELLED',
  SIGN_FAILED: 'FAILED',
  SUCCESS: 'SIGNED',
  WAITING_FOR_SIGNER_CONFIRM: 'PENDING_USER_CONFIRMATION',
};

export function mapSmartCaTransactionStatus(
  status: number | string | undefined,
  description?: string | null,
): SmartCaTransactionStatus {
  const numeric = typeof status === 'string' ? Number(status) : status;
  if (typeof numeric === 'number' && Number.isFinite(numeric)) {
    const mapped = STATUS_BY_CODE[numeric];
    if (mapped) return mapped;
  }
  const normalized = description?.trim().toUpperCase();
  if (normalized && STATUS_BY_DESCRIPTION[normalized]) {
    return STATUS_BY_DESCRIPTION[normalized];
  }
  return 'FAILED';
}

export function mapSmartCaProviderError(error: unknown): AppException {
  if (!(error instanceof SmartCaHttpError)) {
    return new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
  }
  if (error.kind === 'NETWORK' || error.kind === 'TIMEOUT') {
    return new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
  }

  const code = Number(error.providerCode);
  if (code >= 60000 && code <= 61000) {
    return new AppException(ErrorCode.SMART_CA_CREDENTIAL_INVALID);
  }
  if (code === 62000 || code === 62001) {
    return new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
  }
  if (code === 62002) {
    return new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
  }
  if (code === 62003) {
    return new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED);
  }
  if (code === 62010 || (code >= 64000 && code <= 64002)) {
    return new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
  }
  if (code >= 63000 && code <= 63002) {
    return new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
  }
  if (error.httpStatus && error.httpStatus >= 500) {
    return new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
  }
  return new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
}
