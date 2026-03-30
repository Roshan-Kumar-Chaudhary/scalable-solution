import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ErrorLogService } from './error-log.service';

@Catch()
@Injectable()
export class ErrorLogExceptionFilter implements ExceptionFilter {
  constructor(private readonly errorLogService: ErrorLogService) {}

  async catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const message = this.extractMessage(exception, exceptionResponse);

    const log = await this.errorLogService.captureException({
      source: process.env.ERROR_LOG_SOURCE || process.env.APP_NAME || 'nestjs-tutorial',
      environment: process.env.NODE_ENV || 'development',
      service: process.env.APP_NAME || 'nestjs-tutorial',
      method: request.method,
      path: request.originalUrl || request.url,
      statusCode,
      message,
      stack: exception instanceof Error ? exception.stack : undefined,
      requestId: this.extractRequestId(request),
      serverName: process.env.HOSTNAME,
      ipAddress: request.ip,
      userAgent: request.get('user-agent'),
      requestHeaders: request.headers,
      requestBody: request.body,
      queryParams: request.query,
      routeParams: request.params,
      meta: {
        exceptionName: exception instanceof Error ? exception.name : 'UnknownException',
        response: exceptionResponse,
      },
    });

    if (response.headersSent) {
      return;
    }

    response.status(statusCode).json({
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.originalUrl || request.url,
      message,
      logId: log?.id ?? null,
    });
  }

  private extractMessage(exception: unknown, exceptionResponse: unknown): string {
    if (typeof exceptionResponse === 'string') {
      return exceptionResponse;
    }

    if (this.hasMessage(exceptionResponse)) {
      const { message } = exceptionResponse;

      if (Array.isArray(message)) {
        return message.join(', ');
      }

      if (typeof message === 'string') {
        return message;
      }
    }

    if (exception instanceof Error) {
      return exception.message;
    }

    return 'Internal server error';
  }

  private extractRequestId(request: Request): string | undefined {
    const requestIdHeader = request.headers['x-request-id'];

    if (Array.isArray(requestIdHeader)) {
      return requestIdHeader[0];
    }

    return requestIdHeader;
  }

  private hasMessage(
    value: unknown,
  ): value is {
    message?: string | string[];
  } {
    return typeof value === 'object' && value !== null && 'message' in value;
  }
}
