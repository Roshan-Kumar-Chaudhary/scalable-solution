import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ErrorLogController } from './error-log.controller';
import { ErrorLogExceptionFilter } from './error-log.exception-filter';
import { ErrorLogApiKeyGuard } from './error-log.api-key.guard';
import { ErrorLogService } from './error-log.service';

@Module({
  controllers: [ErrorLogController],
  providers: [
    ErrorLogService,
    ErrorLogApiKeyGuard,
    {
      provide: APP_FILTER,
      useClass: ErrorLogExceptionFilter,
    },
  ],
})
export class ErrorLogModule {}
