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

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const requestUrl = this.safeRequestUrl(request.url);

    const mongoStatus = this.mongoStatus(exception);
    const isAppException = exception instanceof AppException;
    const status = isAppException
      ? exception.getStatus()
      : exception instanceof HttpException
        ? exception.getStatus()
        : (mongoStatus ?? HttpStatus.INTERNAL_SERVER_ERROR);

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;

    const body =
      typeof exceptionResponse === 'object' && exceptionResponse !== null
        ? (exceptionResponse as ErrorResponseBody)
        : undefined;

    if (!(exception instanceof HttpException)) {
      const message =
        exception instanceof Error ? exception.message : 'Unknown exception';
      this.logger.error(
        `[${request.method} ${requestUrl}] ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(
        `[${request.method} ${requestUrl}] HTTP ${status}: ${JSON.stringify(body?.message ?? body ?? exceptionResponse)}`,
      );
    }

    const errorCode = isAppException
      ? exception.code
      : (body?.error ??
        body?.code ??
        this.mongoErrorCode(exception) ??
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
          this.mongoMessage(exception))
        : this.mongoMessage(exception);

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

  private mongoStatus(exception: unknown): number | undefined {
    if (
      exception instanceof mongo.MongoServerError &&
      exception.code === 11000
    ) {
      return HttpStatus.CONFLICT;
    }
    if (
      exception instanceof MongooseError.CastError ||
      exception instanceof MongooseError.ValidationError
    ) {
      return HttpStatus.BAD_REQUEST;
    }
    return undefined;
  }

  private mongoErrorCode(exception: unknown): string | undefined {
    if (
      exception instanceof mongo.MongoServerError &&
      exception.code === 11000
    ) {
      return 'DUPLICATE_RESOURCE';
    }
    if (exception instanceof MongooseError.CastError) return 'INVALID_ID';
    if (exception instanceof MongooseError.ValidationError) {
      return 'VALIDATION_ERROR';
    }
    return undefined;
  }

  private mongoMessage(exception: unknown): string | undefined {
    if (
      exception instanceof mongo.MongoServerError &&
      exception.code === 11000
    ) {
      return 'A resource with the same unique value already exists';
    }
    if (exception instanceof MongooseError.CastError) {
      return 'The supplied identifier is invalid';
    }
    if (exception instanceof MongooseError.ValidationError) {
      return 'The supplied data is invalid';
    }
    return undefined;
  }
}
