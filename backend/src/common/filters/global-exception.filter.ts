import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Error as MongooseError, mongo } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCatalog } from '@common/constants/error-code.constant';

interface ErrorResponseBody {
  error?: string;
  message?: string | string[];
  statusCode?: number;
  code?: string;
}

interface MongoErrorDetails {
  status: HttpStatus;
  code: string;
  message: string;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const requestUrl = this.safeRequestUrl(request.url);

    const mongoError = this.mongoErrorDetails(exception);
    const isAppException = exception instanceof AppException;
    const status = isAppException
      ? exception.getStatus()
      : exception instanceof HttpException
        ? exception.getStatus()
        : (mongoError?.status ?? HttpStatus.INTERNAL_SERVER_ERROR);

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;

    const body =
      typeof exceptionResponse === 'object' && exceptionResponse !== null
        ? (exceptionResponse as ErrorResponseBody)
        : undefined;

    // Only fixed event names and numeric HTTP status reach the console sink.
    // Response construction below intentionally retains its existing contract.
    if (!(exception instanceof HttpException)) {
      this.logger.error({ event: 'http.unhandled_exception', status });
    } else {
      this.logger.warn({ event: 'http.request_rejected', status });
    }

    const errorCode = isAppException
      ? exception.code
      : (body?.error ??
        body?.code ??
        mongoError?.code ??
        (exception instanceof HttpException
          ? this.httpStatusCode(status)
          : ErrorCatalog.INTERNAL_SERVER_ERROR.code));
    const safeMessage = isAppException
      ? body?.message
      : exception instanceof HttpException
        ? (body?.message ??
          (typeof exceptionResponse === 'string'
            ? exceptionResponse
            : undefined) ??
          mongoError?.message)
        : mongoError?.message;

    response.status(status).json({
      success: false,
      error: {
        code: errorCode,
        message: safeMessage ?? ErrorCatalog.INTERNAL_SERVER_ERROR.message,
        statusCode: status,
      },
      timestamp: new Date().toISOString(),
      path: requestUrl,
    });
  }

  private safeRequestUrl(url: string): string {
    const path = url.split('?')[0];
    // OAuth codes and state must not enter logs or error-response URLs.
    return /\/integrations\/smart-ca\/oauth(?:\/|$)/.test(path) ? path : url;
  }

  private httpStatusCode(status: number): string {
    return HttpStatus[status] ?? ErrorCatalog.INTERNAL_SERVER_ERROR.code;
  }

  private mongoErrorDetails(exception: unknown): MongoErrorDetails | undefined {
    if (
      exception instanceof mongo.MongoServerError &&
      exception.code === 11000
    ) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'DUPLICATE_RESOURCE',
        message: 'A resource with the same unique value already exists',
      };
    }
    if (exception instanceof MongooseError.CastError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_ID',
        message: 'The supplied identifier is invalid',
      };
    }
    if (exception instanceof MongooseError.ValidationError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'The supplied data is invalid',
      };
    }
    return undefined;
  }
}
