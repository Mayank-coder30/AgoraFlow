import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { AppError, ErrorCodes } from '../../shared/errors';

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(AppExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof AppError) {
      // Log metadata server-side for debugging — never send to client
      if (exception.metadata) {
        this.logger.warn(
          `${exception.code}: ${exception.message}`,
          { metadata: exception.metadata },
        );
      }

      return response.status(exception.statusCode).json({
        success: false,
        error: {
          code: exception.code,
          message: exception.message,
        },
      });
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      // Preserve Terminus health check payloads on 503
      if (
        exception instanceof ServiceUnavailableException &&
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null &&
        'status' in exceptionResponse &&
        (exceptionResponse as { status: unknown }).status === 'error'
      ) {
        return response.status(status).json(exceptionResponse);
      }

      let message = exception.message;
      let code: string = 'HTTP_ERROR';
      let details: string[] | undefined;

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const body = exceptionResponse as {
          message?: string | string[];
          code?: string;
        };
        if (Array.isArray(body.message) && body.message.length > 0) {
          details = body.message.filter((m): m is string => typeof m === 'string');
          message = details.join('; ');
          code = ErrorCodes.VALIDATION_ERROR;
        } else if (typeof body.message === 'string' && body.message.trim()) {
          message = body.message;
        }
        if (typeof body.code === 'string' && body.code.trim()) {
          code = body.code;
        }
      }

      return response.status(status).json({
        success: false,
        error: {
          code,
          message,
          ...(details ? { details } : {}),
        },
      });
    }

    // Unexpected errors — log full details, return safe message
    // Nest's Logger + pino often omit `Error` as a second arg; log a string the host can index.
    const detail =
      exception instanceof Error
        ? `${exception.name}: ${exception.message}\n${exception.stack ?? ''}`
        : JSON.stringify(exception);
    this.logger.error(detail);

    return response.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      },
    });
  }
}
