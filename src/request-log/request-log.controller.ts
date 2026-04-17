import { Controller, Get, Param, Query, UseGuards, ValidationPipe } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GetUser } from 'src/auth/decorator';
import { JwtGuard } from 'src/auth/guard';
import { ListRequestLogQueryDto } from './dto/list-request-log-query.dto';
import { RequestLogService } from './request-log.service';

@Controller('request-logs')
@UseGuards(JwtGuard)
export class RequestLogController {
  constructor(private readonly requestLogService: RequestLogService) {}

  @Get()
  list(
    @GetUser() user: { id: string; role: UserRole },
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListRequestLogQueryDto,
  ) {
    return this.requestLogService.listLogs(query, user);
  }

  @Get(':id')
  getById(
    @Param('id') id: string,
    @GetUser() user: { id: string; role: UserRole },
  ) {
    return this.requestLogService.getLogById(id, user);
  }
}
