import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { Request, Response } from 'express';
import { RequestLogService } from './request-log.service';

@Injectable()
export class RequestLogInterceptor implements NestInterceptor {
  constructor(private readonly requestLogService: RequestLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const startedAt = Date.now();
    let responseBody: unknown;

    const originalJson = response.json.bind(response);
    response.json = ((body: unknown) => {
      responseBody = body;
      return originalJson(body);
    }) as Response['json'];

    const originalSend = response.send.bind(response);
    response.send = ((body: unknown) => {
      if (responseBody === undefined) {
        responseBody = body;
      }

      return originalSend(body);
    }) as Response['send'];

    return next.handle().pipe(
      finalize(() => {
        void this.requestLogService.captureRequest({
          user: request.user as
            | { id?: string; role?: UserRole }
            | undefined,
          request,
          response,
          durationMs: Date.now() - startedAt,
          responseBody,
        });
      }),
    );
  }
}
