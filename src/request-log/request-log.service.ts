import { Injectable, MessageEvent, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { Request, Response } from 'express';
import { Observable, Subject, concat, of } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { PrismaService } from 'src/prisma/prisma.service';
import { ListRequestLogQueryDto } from './dto/list-request-log-query.dto';
import { toJsonMeta } from './request-log.utils';

type RequestLogStreamItem = {
  id: string;
  userId: string | null;
  action: string;
  ip: string | null;
  userAgent: string | null;
  meta: Prisma.JsonValue | null;
  createdAt: Date;
};

@Injectable()
export class RequestLogService {
  private readonly logEvents$ = new Subject<RequestLogStreamItem>();

  constructor(private readonly prisma: PrismaService) {}

  async captureRequest(params: {
    user?: { id?: string; role?: UserRole };
    request: Request;
    response: Response;
    durationMs: number;
    responseBody?: unknown;
  }) {
    const { user, request, response, durationMs, responseBody } = params;
    const meta = toJsonMeta({
      method: request.method,
      path: request.originalUrl || request.url,
      routePath: request.route?.path,
      statusCode: response.statusCode,
      durationMs,
      params: request.params,
      query: request.query,
      body: request.body,
      response: responseBody,
    });

    try {
      const log = await this.prisma.auditLog.create({
        data: {
          userId: user?.id ?? null,
          action: 'HTTP_REQUEST',
          ip: request.ip,
          userAgent: request.get('user-agent') ?? null,
          meta,
        },
      });

      this.logEvents$.next(log);
    } catch {
      this.logEvents$.next({
        id: `ephemeral-${Date.now()}`,
        userId: user?.id ?? null,
        action: 'HTTP_REQUEST',
        ip: request.ip ?? null,
        userAgent: request.get('user-agent') ?? null,
        meta: (meta ?? null) as Prisma.JsonValue | null,
        createdAt: new Date(),
      });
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

  streamLogs(
    query: ListRequestLogQueryDto,
    viewer: { id: string; role: UserRole },
  ): Observable<MessageEvent> {
    return concat(
      of<MessageEvent>({
        type: 'connected',
        data: {
          status: 'connected',
          scope:
            viewer.role === UserRole.ADMIN || viewer.role === UserRole.SUPPORT
              ? query.scope ?? 'own'
              : 'own',
          timestamp: new Date().toISOString(),
        },
      }),
      this.logEvents$.pipe(
        filter((log) => this.matchesStreamLog(log, query, viewer)),
        map((log) => ({
          type: 'request-log',
          data: log,
        })),
      ),
    );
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

  private matchesStreamLog(
    log: RequestLogStreamItem,
    query: ListRequestLogQueryDto,
    viewer: { id: string; role: UserRole },
  ) {
    if (!this.canViewLog(log, viewer)) {
      return false;
    }

    const meta =
      log.meta && typeof log.meta === 'object' && !Array.isArray(log.meta)
        ? (log.meta as Record<string, unknown>)
        : {};
    const method =
      typeof meta.method === 'string' ? meta.method.toUpperCase() : '';
    const path = typeof meta.path === 'string' ? meta.path : '';

    if (query.scope !== 'all' && log.userId !== viewer.id) {
      return false;
    }

    if (query.method && method !== query.method.toUpperCase()) {
      return false;
    }

    if (query.path && !path.includes(query.path)) {
      return false;
    }

    if (query.search) {
      const normalizedSearch = query.search.toLowerCase();
      if (
        !method.toLowerCase().includes(normalizedSearch) &&
        !path.toLowerCase().includes(normalizedSearch)
      ) {
        return false;
      }
    }

    return true;
  }
}
