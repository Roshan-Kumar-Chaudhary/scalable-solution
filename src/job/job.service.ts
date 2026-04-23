// src/job/job.service.ts
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JobStatus, Prisma } from '@prisma/client';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateTestJobDto } from './dto/create-test-job.dto';
import { ListGalleryDto } from './dto/list-gallery.dto';
import { UpdateJobShareDto } from './dto/update-job-share.dto';

type GallerySort = 'latest' | 'popular';

@Injectable()
export class JobService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) { }

  private readonly TEST_DRAWING_PLACEHOLDER = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WnSUswAAAAASUVORK5CYII=',
    'base64',
  );

  private normalizeCaption(value?: string | null) {
    if (value == null) {
      return undefined;
    }

    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private galleryWhere: Prisma.JobWhereInput = {
    isPublic: true,
    status: JobStatus.COMPLETED,
    outputFileId: { not: null },
  };

  private mapPublicJob(job: {
    id: string;
    prompt: string | null;
    motionPreset: string;
    durationMs: number | null;
    createdAt: Date;
    sharedAt: Date | null;
    sharedCaption: string | null;
    viewCount: number;
    likeCount: number;
    drawingFile: { url: string | null } | null;
    outputFile: { url: string | null } | null;
    user: { id: string; name: string | null; avatarUrl: string | null };
    likes?: Array<{ userId: string }>;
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
      likeCount: job.likeCount,
      likedByMe: Array.isArray(job.likes) ? job.likes.length > 0 : false,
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
    likeCount: number;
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
      likeCount: job.likeCount,
      canShare: job.status === JobStatus.COMPLETED && Boolean(job.outputFile?.url),
    };
  }

  async listPublicJobs(query: ListGalleryDto, viewerId?: string) {
    const skip = (query.page - 1) * query.take;
    const orderBy =
      query.sort === 'latest'
        ? [
          { sharedAt: 'desc' as const },
          { createdAt: 'desc' as const },
        ]
        : [
          { likeCount: 'desc' as const },
          { viewCount: 'desc' as const },
          { sharedAt: 'desc' as const },
          { createdAt: 'desc' as const },
        ];

    const [total, jobs] = await this.prisma.$transaction([
      this.prisma.job.count({ where: this.galleryWhere }),
      this.prisma.job.findMany({
        where: this.galleryWhere,
        orderBy,
        skip,
        take: query.take,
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
          ...(viewerId
            ? {
              likes: {
                where: { userId: viewerId },
                select: { userId: true },
              },
            }
            : {}),
        },
      }),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / query.take);

    return {
      items: jobs.map((job) => this.mapPublicJob(job)),
      page: query.page,
      take: query.take,
      total,
      totalPages,
      sort: query.sort,
      hasMore: skip + jobs.length < total,
    };
  }

  async listNewestPublicJobs(query: ListGalleryDto, viewerId?: string) {
    return this.listPublicJobs(
      {
        ...query,
        sort: 'latest',
      },
      viewerId,
    );
  }

  async getPublicJobById(jobId: string, viewerId?: string) {
    const job = await this.prisma.job.findFirst({
      where: {
        id: jobId,
        ...this.galleryWhere,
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
        ...(viewerId
          ? {
            likes: {
              where: { userId: viewerId },
              select: { userId: true },
            },
          }
          : {}),
      },
    });

    if (!job) {
      throw new NotFoundException('Shared creation not found');
    }

    await this.prisma.job.update({
      where: {
        id: job.id,
      },
      data: {
        viewCount: { increment: 1 },
      },
    });

    return this.mapPublicJob({
      ...job,
      viewCount: job.viewCount + 1,
    });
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

  async deleteFailedJob(jobId: string, userId: string) {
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

    if (job.status !== JobStatus.FAILED) {
      throw new ConflictException('Only failed jobs can be deleted');
    }

    const assetsToDelete = [
      job.drawingFile
        ? {
          publicId: job.drawingFile.key,
          resourceType: 'image' as const,
        }
        : null,
      job.outputFile
        ? {
          publicId: job.outputFile.key,
          resourceType: 'video' as const,
        }
        : null,
    ].filter((asset): asset is { publicId: string; resourceType: 'image' | 'video' } =>
      Boolean(asset?.publicId),
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.job.delete({
        where: {
          id: job.id,
        },
      });

      const fileIds = [job.drawingFileId, job.outputFileId].filter(
        (fileId): fileId is string => Boolean(fileId),
      );

      if (fileIds.length > 0) {
        await tx.fileObject.deleteMany({
          where: {
            id: {
              in: fileIds,
            },
          },
        });
      }
    });

    await Promise.allSettled(
      assetsToDelete.map((asset) =>
        this.cloudinary.destroyAsset(asset.publicId, asset.resourceType),
      ),
    );
  }


  async deletePublishedJob(jobId: string, userId: string) {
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

    if (job.status !== JobStatus.COMPLETED) {
      throw new ConflictException('Only completed jobs can be deleted');
    }

    const assetsToDelete = [
      job.drawingFile
        ? {
          publicId: job.drawingFile.key,
          resourceType: 'image' as const,
        }
        : null,
      job.outputFile
        ? {
          publicId: job.outputFile.key,
          resourceType: 'video' as const,
        }
        : null,
    ].filter((asset): asset is { publicId: string; resourceType: 'image' | 'video' } =>
      Boolean(asset?.publicId),
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.job.delete({
        where: {
          id: job.id,
        },
      });

      const fileIds = [job.drawingFileId, job.outputFileId].filter(
        (fileId): fileId is string => Boolean(fileId),
      );

      if (fileIds.length > 0) {
        await tx.fileObject.deleteMany({
          where: {
            id: {
              in: fileIds,
            },
          },
        });
      }
    });

    await Promise.allSettled(
      assetsToDelete.map((asset) =>
        this.cloudinary.destroyAsset(asset.publicId, asset.resourceType),
      ),
    );
  }
  async createTestUploadJob(
    userId: string,
    dto: CreateTestJobDto,
    files: {
      video?: Express.Multer.File;
      drawing?: Express.Multer.File;
    },
  ) {
    const videoFile = this.validateVideoFile(files.video);
    const drawingFile = this.validateDrawingFile(files.drawing);
    const now = new Date();
    const prompt = dto.prompt?.trim() || null;
    const motionPreset = dto.motionPreset?.trim() || 'manual_upload';
    const isPublic = dto.isPublic ?? false;
    const caption = this.normalizeCaption(dto.caption);

    let uploadedDrawing:
      | {
        secureUrl: string;
        publicId: string;
        bytes: number;
        format?: string;
      }
      | undefined;
    let uploadedVideo:
      | {
        secureUrl: string;
        publicId: string;
        bytes: number;
        format?: string;
      }
      | undefined;

    try {
      uploadedDrawing = await this.cloudinary.uploadBuffer({
        buffer: drawingFile.buffer,
        folder: 'test-drawings',
        resource_type: 'image',
      });

      uploadedVideo = await this.cloudinary.uploadBuffer({
        buffer: videoFile.buffer,
        folder: 'test-outputs',
        resource_type: 'video',
      });

      const uploadedDrawingAsset = uploadedDrawing;
      const uploadedVideoAsset = uploadedVideo;

      const createdJob = await this.prisma.$transaction(async (tx) => {
        const drawing = await tx.fileObject.create({
          data: {
            userId,
            kind: 'DRAWING',
            status: 'READY',
            bucket: 'cloudinary',
            key: uploadedDrawingAsset.publicId,
            url: uploadedDrawingAsset.secureUrl,
            mimeType: drawingFile.mimetype,
            sizeBytes: BigInt(uploadedDrawingAsset.bytes),
          },
        });

        const output = await tx.fileObject.create({
          data: {
            userId,
            kind: 'OUTPUT',
            status: 'READY',
            bucket: 'cloudinary',
            key: uploadedVideoAsset.publicId,
            url: uploadedVideoAsset.secureUrl,
            mimeType: videoFile.mimetype,
            sizeBytes: BigInt(uploadedVideoAsset.bytes),
            durationMs: dto.durationMs ?? null,
          },
        });

        return tx.job.create({
          data: {
            userId,
            drawingFileId: drawing.id,
            outputFileId: output.id,
            status: JobStatus.COMPLETED,
            providerName: 'MANUAL_UPLOAD',
            providerMeta: {
              source: 'test-upload',
              uploadedManually: true,
            } satisfies Prisma.InputJsonValue,
            prompt,
            motionPreset,
            durationMs: dto.durationMs ?? null,
            watermark: false,
            startedAt: now,
            finishedAt: now,
            isPublic,
            sharedCaption: isPublic ? caption ?? null : null,
            sharedAt: isPublic ? now : null,
          },
          include: {
            drawingFile: true,
            outputFile: true,
          },
        });
      });

      return {
        message: 'Test upload job created successfully',
        job: this.mapOwnerJob(createdJob),
      };
    } catch (error) {
      if (uploadedDrawing) {
        await this.cloudinary
          .destroyAsset(uploadedDrawing.publicId, 'image')
          .catch(() => undefined);
      }

      if (uploadedVideo) {
        await this.cloudinary
          .destroyAsset(uploadedVideo.publicId, 'video')
          .catch(() => undefined);
      }

      throw error;
    }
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

    return {
      id: updated.id,
      isPublic: updated.isPublic,
      sharedCaption: updated.sharedCaption,
      sharedAt: updated.sharedAt,
      viewCount: updated.viewCount,
      likeCount: updated.likeCount,
      canShare:
        updated.status === JobStatus.COMPLETED && Boolean(updated.outputFile?.url),
    };
  }

  async likePublicJob(jobId: string, userId: string) {
    await this.ensurePublicJob(jobId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.jobLike.findUnique({
        where: {
          jobId_userId: {
            jobId,
            userId,
          },
        },
      });

      if (existing) {
        return;
      }

      await tx.jobLike.create({
        data: {
          jobId,
          userId,
        },
      });

      await tx.job.update({
        where: { id: jobId },
        data: {
          likeCount: {
            increment: 1,
          },
        },
      });
    });

    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { likeCount: true },
    });

    return {
      jobId,
      liked: true,
      likeCount: job?.likeCount ?? 0,
    };
  }

  // Returns only creations the user has actually shared publicly.
  async listJobsofMyPublishedVideo(userId: string, page = 1, take = 50) {
    const skip = (page - 1) * take;
    const where: Prisma.JobWhereInput = {
      userId,
      isPublic: true,
      sharedAt: { not: null },
      status: JobStatus.COMPLETED,
      outputFileId: { not: null },
    };

    const [total, jobs] = await this.prisma.$transaction([
      this.prisma.job.count({ where }),
      this.prisma.job.findMany({
        where,
        orderBy: [
          { sharedAt: 'desc' },
          { createdAt: 'desc' },
        ],
        include: {
          drawingFile: true,
          outputFile: true,
        },
        skip,
        take,
      }),
    ]);

    return {
      items: jobs.map((job) => this.mapOwnerJob(job)),
      page,
      take,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / take),
      hasMore: skip + jobs.length < total,
    };
  }


  async unlikePublicJob(jobId: string, userId: string) {
    await this.ensurePublicJob(jobId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.jobLike.findUnique({
        where: {
          jobId_userId: {
            jobId,
            userId,
          },
        },
      });

      if (!existing) {
        return;
      }

      await tx.jobLike.delete({
        where: {
          jobId_userId: {
            jobId,
            userId,
          },
        },
      });

      await tx.job.update({
        where: { id: jobId },
        data: {
          likeCount: {
            decrement: 1,
          },
        },
      });
    });

    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { likeCount: true },
    });

    return {
      jobId,
      liked: false,
      likeCount: job?.likeCount ?? 0,
    };
  }

  // get all the list of all publihed jobs for Admin dashboard with pagination and sorting    
  async listPublishedJobsForAdmin(page = 1, take = 50) {
    const skip = (page - 1) * take;
    const where: Prisma.JobWhereInput = {
      isPublic: true,
      sharedAt: { not: null },
      status: JobStatus.COMPLETED,
      outputFileId: { not: null },
    };

    const [total, jobs] = await this.prisma.$transaction([
      this.prisma.job.count({ where }),
      this.prisma.job.findMany({
        where,
        orderBy: [
          { sharedAt: 'desc' },
          { createdAt: 'desc' },
        ],
        include: {
          drawingFile: true,
          outputFile: true,
          user: {
            select: {
              id: true,
              name: true,
              avatarUrl: true,
            },
          },
        },
        skip,
        take,
      }),
    ]);

    return {
      items: jobs.map((job) => this.mapPublicJob(job)),
      page,
      take,
      total,

      totalPages: total === 0 ? 0 : Math.ceil(total / take),

      hasMore: skip + jobs.length < total,


    };
  }


  private async ensurePublicJob(jobId: string) {
    const job = await this.prisma.job.findFirst({
      where: {
        id: jobId,
        ...this.galleryWhere,
      },
      select: {
        id: true,
      },
    });

    if (!job) {
      throw new NotFoundException('Public animation not found');
    }
  }

  private validateVideoFile(file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No video provided');
    }

    if (!file.mimetype?.startsWith('video/')) {
      throw new BadRequestException('Only video uploads are allowed for video');
    }

    if (!file.buffer) {
      throw new BadRequestException('Video file buffer is missing');
    }

    return file;
  }

  private validateDrawingFile(file?: Express.Multer.File) {
    if (!file) {
      return {
        buffer: this.TEST_DRAWING_PLACEHOLDER,
        mimetype: 'image/png',
      } as Express.Multer.File;
    }

    if (!file.mimetype?.startsWith('image/')) {
      throw new BadRequestException('Only image uploads are allowed for drawing');
    }

    if (!file.buffer) {
      throw new BadRequestException('Drawing file buffer is missing');
    }

    return file;
  }
}
