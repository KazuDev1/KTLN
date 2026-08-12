import { HttpException } from '@nestjs/common';
import {
  ErrorCatalog,
  ErrorCode,
  ErrorDefinition,
} from '@common/constants/error-code.constant';

export interface AppExceptionOptions {
  message?: string;
  details?: Record<string, unknown>;
  cause?: unknown;
}

/** Business exception resolved from the centralized catalog. */
export class AppException extends HttpException {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, options: AppExceptionOptions = {}) {
    const error: ErrorDefinition = ErrorCatalog[code];
    super(
      {
        error: code,
        message: options.message ?? error.message,
        ...(options.details ?? {}),
      },
      error.status,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.code = code;
  }
}
