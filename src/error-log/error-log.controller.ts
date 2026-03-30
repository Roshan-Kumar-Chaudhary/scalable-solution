import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CreateErrorLogDto } from './dto/create-error-log.dto';
import { ListErrorLogQueryDto } from './dto/list-error-log-query.dto';
import { ResolveErrorLogDto } from './dto/resolve-error-log.dto';
import { ErrorLogApiKeyGuard } from './error-log.api-key.guard';
import { ErrorLogService } from './error-log.service';

@Controller('error-logs')
@UseGuards(ErrorLogApiKeyGuard)
export class ErrorLogController {
  constructor(private readonly errorLogService: ErrorLogService) {}

  @Post('report')
  report(@Body() dto: CreateErrorLogDto) {
    return this.errorLogService.createManualLog(dto);
  }

  @Get()
  list(@Query() query: ListErrorLogQueryDto) {
    return this.errorLogService.listLogs(query);
  }

  @Get(':id')
  getById(@Param('id') id: string) {
    return this.errorLogService.getLogById(id);
  }

  @Patch(':id/resolve')
  resolve(@Param('id') id: string, @Body() dto: ResolveErrorLogDto) {
    return this.errorLogService.resolveLog(id, dto);
  }
}
