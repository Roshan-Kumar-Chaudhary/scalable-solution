// src/job/job.service.ts
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { UpdateJobShareDto } from './dto/update-job-share.dto';

type GallerySort = 'latest' | 'popular';

@Injectable()
export class JobService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeTake(value: number | string | undefined, fallback = 20) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }

    return Math.min(Math.floor(parsed), 50);
  }

  private normalizePage(value: number | string | undefined, fallback = 1) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }

    return Math.floor(parsed);
  }

  private normalizeSort(value?: string): GallerySort {
    return value === 'latest' ? 'latest' : 'popular';
  }

  private normalizeCaption(value?: string | null) {
    if (value == null) {
      return undefined;
    }

    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private mapPublicJob(job: {
    id: string;
    prompt: string | null;
    motionPreset: string;
    durationMs: number | null;
    createdAt: Date;
    sharedAt: Date | null;
    sharedCaption: string | null;
    viewCount: number;
    drawingFile: { url: string | null } | null;
    outputFile: { url: string | null } | null;
    user: { id: string; name: string | null; avatarUrl: string | null };
  }) {
    return {
      id: job.id,
      prompt: job.prompt,
      caption: job.sharedCaption,
      motionPreset: job.motionPreset,
      durationMs: job.durationMs,
      drawingUrl: job.drawingFile?.url ?? null,
      outputUrl: job.outputFile?.url ?? null,
      createdAt: job.createdAt,
      sharedAt: job.sharedAt,
      viewCount: job.viewCount,
      creator: {
        id: job.user.id,
        name: job.user.name,
        avatarUrl: job.user.avatarUrl,
      },
    };
  }

  private mapOwnerJob(job: {
    id: string;
    status: JobStatus;
    errorMessage: string | null;
    createdAt: Date;
    startedAt: Date | null;
    finishedAt: Date | null;
    isPublic: boolean;
    sharedAt: Date | null;
    sharedCaption: string | null;
    viewCount: number;
    drawingFile: { url: string | null } | null;
    outputFile: { url: string | null } | null;
  }) {
    return {
      id: job.id,
      status: job.status,
      drawingUrl: job.drawingFile?.url ?? null,
      outputUrl: job.outputFile?.url ?? null,
      error: job.errorMessage ?? null,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      isPublic: job.isPublic,
      sharedAt: job.sharedAt,
      sharedCaption: job.sharedCaption,
      viewCount: job.viewCount,
      canShare: job.status === JobStatus.COMPLETED && Boolean(job.outputFile?.url),
    };
  }

  async listPublicJobs(
    page?: number | string,
    take?: number | string,
    sort?: string,
  ) {
    const normalizedPage = this.normalizePage(page);
    const normalizedTake = this.normalizeTake(take);
    const normalizedSort = this.normalizeSort(sort);
    const skip = (normalizedPage - 1) * normalizedTake;
    const where = {
      isPublic: true,
      status: JobStatus.COMPLETED,
      outputFileId: { not: null as null | string },
    };
    const orderBy =
      normalizedSort === 'latest'
        ? [
            { sharedAt: 'desc' as const },
            { createdAt: 'desc' as const },
            { viewCount: 'desc' as const },
          ]
        : [
            { viewCount: 'desc' as const },
            { sharedAt: 'desc' as const },
            { createdAt: 'desc' as const },
          ];

    const [total, jobs] = await this.prisma.$transaction([
      this.prisma.job.count({ where }),
      this.prisma.job.findMany({
        where,
        orderBy,
        skip,
        take: normalizedTake,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              avatarUrl: true,
            },
          },
          drawingFile: {
            select: {
              url: true,
            },
          },
          outputFile: {
            select: {
              url: true,
            },
          },
        },
      }),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / normalizedTake);

    return {
      items: jobs.map((job) => this.mapPublicJob(job)),
      page: normalizedPage,
      take: normalizedTake,
      total,
      totalPages,
      sort: normalizedSort,
      hasMore: normalizedPage < totalPages,
    };
  }

  async getPublicJobById(jobId: string) {
    const job = await this.prisma.job.findFirst({
      where: {
        id: jobId,
        isPublic: true,
        status: JobStatus.COMPLETED,
        outputFileId: { not: null },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            avatarUrl: true,
          },
        },
        drawingFile: {
          select: {
            url: true,
          },
        },
        outputFile: {
          select: {
            url: true,
          },
        },
      },
    });

    if (!job) {
      throw new NotFoundException('Shared creation not found');
    }

    const viewedJob = await this.prisma.job.update({
      where: {
        id: job.id,
      },
      data: {
        viewCount: { increment: 1 },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            avatarUrl: true,
          },
        },
        drawingFile: {
          select: {
            url: true,
          },
        },
        outputFile: {
          select: {
            url: true,
          },
        },
      },
    });

    return this.mapPublicJob(viewedJob);
  }

  async getJobByIdForUser(jobId: string, userId: string) {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, userId },
      include: {
        drawingFile: true,
        outputFile: true,
      },
    });

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    return this.mapOwnerJob(job);
  }

  async listJobsForUser(userId: string, take = 50) {
    const jobs = await this.prisma.job.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        drawingFile: true,
        outputFile: true,
      },
      take,
    });

    return jobs.map((job) => this.mapOwnerJob(job));
  }

  async updateJobSharing(
    jobId: string,
    userId: string,
    dto: UpdateJobShareDto,
  ) {
    const job = await this.prisma.job.findFirst({
      where: {
        id: jobId,
        userId,
      },
      include: {
        drawingFile: true,
        outputFile: true,
      },
    });

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    const isPublic = dto.isPublic ?? true;
    const caption = this.normalizeCaption(dto.caption);
    const hasCaptionUpdate = dto.caption !== undefined;

    if (isPublic) {
      if (job.status !== JobStatus.COMPLETED || !job.outputFile?.url) {
        throw new BadRequestException(
          'Only completed creations with generated output can be shared',
        );
      }
    }

    const updated = await this.prisma.job.update({
      where: {
        id: job.id,
      },
      data: {
        isPublic,
        sharedCaption: isPublic
          ? hasCaptionUpdate
            ? caption
            : (job.sharedCaption ?? null)
          : null,
        sharedAt: isPublic ? (job.sharedAt ?? new Date()) : null,
      },
      include: {
        drawingFile: true,
        outputFile: true,
      },
    });

    return this.mapOwnerJob(updated);
  }
}
