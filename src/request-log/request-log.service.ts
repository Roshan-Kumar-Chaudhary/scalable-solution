import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { Request, Response } from 'express';
import { PrismaService } from 'src/prisma/prisma.service';
import { ListRequestLogQueryDto } from './dto/list-request-log-query.dto';
import { toJsonMeta } from './request-log.utils';

@Injectable()
export class RequestLogService {
  constructor(private readonly prisma: PrismaService) {}

  async captureRequest(params: {
    user?: { id?: string; role?: UserRole };
    request: Request;
    response: Response;
    durationMs: number;
  }) {
    const { user, request, response, durationMs } = params;

    try {
      await this.prisma.auditLog.create({
        data: {
          userId: user?.id ?? null,
          action: 'HTTP_REQUEST',
          ip: request.ip,
          userAgent: request.get('user-agent') ?? null,
          meta: toJsonMeta({
            method: request.method,
            path: request.originalUrl || request.url,
            routePath: request.route?.path,
            statusCode: response.statusCode,
            durationMs,
            params: request.params,
            query: request.query,
            body: request.body,
          }),
        },
      });
    } catch {
      // Best-effort request journaling; never break the API response.
    }
  }

  async listLogs(
    query: ListRequestLogQueryDto,
    viewer: { id: string; role: UserRole },
  ) {
    const take = query.take;
    const skip = (query.page - 1) * query.take;
    const where = this.buildWhereInput(query, viewer);

    const [total, items] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take,
      }),
    ]);

    return {
      items,
      page: query.page,
      take,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / take),
      hasMore: skip + items.length < total,
    };
  }

  async getLogById(id: string, viewer: { id: string; role: UserRole }) {
    const log = await this.prisma.auditLog.findUnique({
      where: { id },
    });

    if (!log || !this.canViewLog(log, viewer)) {
      throw new NotFoundException('Request log not found');
    }

    return log;
  }

  private buildWhereInput(
    query: ListRequestLogQueryDto,
    viewer: { id: string; role: UserRole },
  ): Prisma.AuditLogWhereInput {
    const isPrivileged =
      viewer.role === UserRole.ADMIN || viewer.role === UserRole.SUPPORT;
    const canSeeAll = isPrivileged && query.scope === 'all';
    const andFilters: Prisma.AuditLogWhereInput[] = [];

    if (query.method) {
      andFilters.push({
        meta: {
          path: ['method'],
          equals: query.method.toUpperCase(),
        },
      });
    }

    if (query.path) {
      andFilters.push({
        meta: {
          path: ['path'],
          string_contains: query.path,
        },
      });
    }

    if (query.search) {
      andFilters.push({
        OR: [
          {
            meta: {
              path: ['path'],
              string_contains: query.search,
            },
          },
          {
            meta: {
              path: ['method'],
              string_contains: query.search.toUpperCase(),
            },
          },
        ],
      });
    }

    return {
      action: 'HTTP_REQUEST',
      ...(canSeeAll ? {} : { userId: viewer.id }),
      ...(andFilters.length > 0 ? { AND: andFilters } : {}),
    };
  }

  private canViewLog(
    log: { userId: string | null },
    viewer: { id: string; role: UserRole },
  ) {
    if (viewer.role === UserRole.ADMIN || viewer.role === UserRole.SUPPORT) {
      return true;
    }

    return log.userId === viewer.id;
  }
}
