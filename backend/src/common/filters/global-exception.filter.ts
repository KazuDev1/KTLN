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

interface ErrorResponseBody {
  error?: string;
  message?: string | string[];
  statusCode?: number;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();

    const mongoStatus = this.mongoStatus(exception);
    const status =
      exception instanceof HttpException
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
      this.logger.error(message);
    } else {
      this.logger.warn(
        `[${request.method} ${request.url}] HTTP ${status}: ${JSON.stringify(body?.message ?? body ?? exceptionResponse)}`,
      );
    }

    response.status(status).json({
      success: false,
      error: {
        code:
          body?.error ??
          this.mongoErrorCode(exception) ??
          HttpStatus[status] ??
          'Error',
        message:
          body?.message ??
          this.mongoMessage(exception) ??
          (typeof exceptionResponse === 'string'
            ? exceptionResponse
            : 'Internal server error'),
        statusCode: status,
      },
      timestamp: new Date().toISOString(),
      path: request.url,
    });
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
