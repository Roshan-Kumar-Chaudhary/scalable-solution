// src/job/job.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class JobService {
  constructor(private readonly prisma: PrismaService) {}

  async getJobByIdForUser(jobId: string, userId: string) {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, userId },
      include: { outputFile: true },
    });

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    return {
      id: job.id,
      status: job.status,
      outputUrl: job.outputFile?.url ?? null,
      error: job.errorMessage ?? null,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
    };
  }

  async listJobsForUser(userId: string, take = 50) {
    const jobs = await this.prisma.job.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { outputFile: true },
      take,
    });

    return jobs.map((j) => ({
      id: j.id,
      status: j.status,
      outputUrl: j.outputFile?.url ?? null,
      createdAt: j.createdAt,
      finishedAt: j.finishedAt,
    }));
  }
}