import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateErrorLogDto } from './dto/create-error-log.dto';
import { ListErrorLogQueryDto } from './dto/list-error-log-query.dto';
import { ResolveErrorLogDto } from './dto/resolve-error-log.dto';

type ErrorLogPayload = CreateErrorLogDto;

@Injectable()
export class ErrorLogService {
  private readonly logger = new Logger(ErrorLogService.name);
  private readonly sensitiveKeys = [
    'authorization',
    'cookie',
    'password',
    'secret',
    'token',
    'apiKey',
    'apikey',
    'idToken',
    'refreshToken',
  ];

  constructor(private readonly prisma: PrismaService) {}

  async createManualLog(dto: CreateErrorLogDto) {
    return this.prisma.apiErrorLog.create({
      data: this.buildCreateInput(dto),
    });
  }

  async captureException(payload: ErrorLogPayload) {
    try {
      return await this.prisma.apiErrorLog.create({
        data: this.buildCreateInput(payload),
      });
    } catch (error) {
      this.logger.error(
        'Failed to persist API error log',
        error instanceof Error ? error.stack : String(error),
      );

      return null;
    }
  }

  async listLogs(query: ListErrorLogQueryDto) {
    const where = this.buildWhereInput(query);
    const take = query.limit ?? 50;

    const [total, items] = await this.prisma.$transaction([
      this.prisma.apiErrorLog.count({ where }),
      this.prisma.apiErrorLog.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        take,
      }),
    ]);

    return {
      total,
      items,
    };
  }

  async getLogById(id: string) {
    const log = await this.prisma.apiErrorLog.findUnique({
      where: { id },
    });

    if (!log) {
      throw new NotFoundException('Error log not found');
    }

    return log;
  }

  async resolveLog(id: string, dto: ResolveErrorLogDto) {
    await this.getLogById(id);

    const resolved = dto.resolved ?? true;

    return this.prisma.apiErrorLog.update({
      where: { id },
      data: {
        resolvedAt: resolved ? new Date() : null,
        resolvedNote: dto.note ?? null,
      },
    });
  }

  private buildWhereInput(query: ListErrorLogQueryDto): Prisma.ApiErrorLogWhereInput {
    return {
      source: query.source,
      environment: query.environment,
      statusCode: query.statusCode,
      ...(query.resolved === undefined
        ? {}
        : query.resolved
          ? {
              resolvedAt: {
                not: null,
              },
            }
          : {
              resolvedAt: null,
            }),
      ...(query.search
        ? {
            OR: [
              {
                message: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                path: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                service: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };
  }

  private buildCreateInput(payload: ErrorLogPayload): Prisma.ApiErrorLogCreateInput {
    return {
      source: payload.source,
      environment: payload.environment,
      service: payload.service,
      method: payload.method,
      path: payload.path,
      statusCode: payload.statusCode,
      message: this.truncateString(payload.message, 4000),
      stackTrace: payload.stack
        ? this.truncateString(payload.stack, 20000)
        : undefined,
      requestId: payload.requestId,
      serverName: payload.serverName,
      ipAddress: payload.ipAddress,
      userAgent: payload.userAgent,
      requestHeaders: this.toJson(payload.requestHeaders),
      requestBody: this.toJson(payload.requestBody),
      queryParams: this.toJson(payload.queryParams),
      routeParams: this.toJson(payload.routeParams),
      meta: this.toJson(payload.meta),
    };
  }

  private toJson(
    value: unknown,
  ): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (value === null) {
      return Prisma.JsonNull;
    }

    return this.sanitizeValue(value, 0, new WeakSet()) as Prisma.InputJsonValue;
  }

  private sanitizeValue(
    value: unknown,
    depth: number,
    seen: WeakSet<object>,
  ): unknown {
    if (value === null || value === undefined) {
      return value;
    }

    if (typeof value === 'string') {
      return this.truncateString(value, 5000);
    }

    if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      typeof value === 'bigint'
    ) {
      return typeof value === 'bigint' ? value.toString() : value;
    }

    if (value instanceof Date) {
      return value.toISOString();
    }

    if (Buffer.isBuffer(value)) {
      return `[Buffer ${value.length} bytes]`;
    }

    if (Array.isArray(value)) {
      if (depth >= 4) {
        return `[Array(${value.length})]`;
      }

      return value.slice(0, 50).map((item) => this.sanitizeValue(item, depth + 1, seen));
    }

    if (typeof value === 'object') {
      if (seen.has(value)) {
        return '[Circular]';
      }

      if (depth >= 4) {
        return '[Object]';
      }

      seen.add(value);

      const output: Record<string, unknown> = {};

      for (const [key, nestedValue] of Object.entries(
        value as Record<string, unknown>,
      ).slice(0, 50)) {
        output[key] = this.isSensitiveKey(key)
          ? '[REDACTED]'
          : this.sanitizeValue(nestedValue, depth + 1, seen);
      }

      seen.delete(value);

      return output;
    }

    return String(value);
  }

  private isSensitiveKey(key: string): boolean {
    const loweredKey = key.toLowerCase();

    return this.sensitiveKeys.some((sensitiveKey) =>
      loweredKey.includes(sensitiveKey.toLowerCase()),
    );
  }

  private truncateString(value: string, maxLength: number): string {
    if (value.length <= maxLength) {
      return value;
    }

    return `${value.slice(0, maxLength)}...[truncated]`;
  }
}
