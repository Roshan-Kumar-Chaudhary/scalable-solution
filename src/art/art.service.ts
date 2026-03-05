// // art.service.ts
// import { Injectable, BadRequestException } from '@nestjs/common';
// import { PrismaService } from 'src/prisma/prisma.service';
// import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
// import { animationQueue } from 'src/queue/animation.queue';

// @Injectable()
// export class ArtService {
//   constructor(
//     private prisma: PrismaService,
//     private cloudinary: CloudinaryService,
//   ) {}

//   async createArtWithMedia(userId: string, file: Express.Multer.File) {
//     if (!file) throw new BadRequestException('No image provided');
//     if (!file.mimetype.startsWith('image/')) {
//       throw new BadRequestException('Only image uploads are allowed');
//     }

//     // 1) upload drawing image to Cloudinary
//     const uploaded = await this.cloudinary.uploadBuffer({
//       buffer: file.buffer,
//       folder: 'drawings',
//       resource_type: 'image',
//     });

//     // 2) create FileObject (DRAWING)
//     const drawing = await this.prisma.fileObject.create({
//       data: {
//         userId,
//         kind: 'DRAWING',
//         status: 'READY',
//         bucket: 'cloudinary',
//         key: uploaded.publicId,
//         url: uploaded.secureUrl,
//         mimeType: file.mimetype,
//         sizeBytes: BigInt(uploaded.bytes),
//       },
//     });

//     // 3) create Job (QUEUED)
//     const job = await this.prisma.job.create({
//       data: {
//         userId,
//         drawingFileId: drawing.id,
//         status: 'QUEUED',
//         providerName: 'SEEDANCE',
//         motionPreset: 'default_5s',
//         durationMs: 6000,
//         fps: 24,
//         watermark: true,
//       },
//       select: { id: true, status: true },
//     });

//     // 4) push to BullMQ
//     await animationQueue.add(
//       'generate',
//       { jobId: job.id },
//       { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
//     );

//     return { jobId: job.id, status: job.status };
//   }
// }

// art.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { animationQueue } from 'src/queue/animation.queue';
import { Plan } from '@prisma/client';

@Injectable()
export class ArtService {
  constructor(
    private prisma: PrismaService,
    private cloudinary: CloudinaryService,
  ) {}

  private readonly DAILY_FREE_LIMIT = 5;

  private startOfTodayUtc(): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  /**
   * Enforces daily quota for FREE users:
   * - resets dailyUsed at UTC midnight
   * - blocks if dailyUsed >= 5
   * - increments dailyUsed by 1 when allowed
   */
  private async enforceDailyQuota(tx: PrismaService, userId: string) {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { plan: true, dailyUsed: true, dailyResetAt: true },
    });

    if (!user) throw new BadRequestException('User not found');

    // Paid users => unlimited
    if (user.plan === Plan.PRO || user.plan === Plan.ENTERPRISE) {
      return;
    }

    const todayUtc = this.startOfTodayUtc();

    // Reset daily counter if last reset is before today UTC
    if (user.dailyResetAt < todayUtc) {
      await tx.user.update({
        where: { id: userId },
        data: { dailyUsed: 0, dailyResetAt: todayUtc },
      });
      user.dailyUsed = 0 as any;
    }

    // Re-fetch dailyUsed after reset OR just count from db again
    const fresh = await tx.user.findUnique({
      where: { id: userId },
      select: { dailyUsed: true },
    });

    const used = fresh?.dailyUsed ?? 0;

    if (used >= this.DAILY_FREE_LIMIT) {
      throw new BadRequestException(
        'Daily free limit reached (5/day). Upgrade for unlimited.',
      );
    }

    // Increment usage for FREE
    await tx.user.update({
      where: { id: userId },
      data: { dailyUsed: { increment: 1 } },
    });
  }

  async createArtWithMedia(userId: string, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No image provided');
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Only image uploads are allowed');
    }

    // ✅ Run quota + job creation in one transaction to avoid race conditions
    const result = await this.prisma.$transaction(async (tx) => {
      // 0) enforce daily quota
      await this.enforceDailyQuota(tx as any, userId);

      // 1) upload drawing image to Cloudinary (outside DB but inside request flow)
      const uploaded = await this.cloudinary.uploadBuffer({
        buffer: file.buffer,
        folder: 'drawings',
        resource_type: 'image',
      });

      // 2) create FileObject (DRAWING)
      const drawing = await tx.fileObject.create({
        data: {
          userId,
          kind: 'DRAWING',
          status: 'READY',
          bucket: 'cloudinary',
          key: uploaded.publicId,
          url: uploaded.secureUrl,
          mimeType: file.mimetype,
          sizeBytes: BigInt(uploaded.bytes),
        },
      });

      // 3) create Job (QUEUED)
      const job = await tx.job.create({
        data: {
          userId,
          drawingFileId: drawing.id,
          status: 'QUEUED',
          providerName: 'SEEDANCE',
          motionPreset: 'default_5s',
          durationMs: 6000,
          fps: 24,
          watermark: true,
        },
        select: { id: true, status: true },
      });

      return job;
    });

    // 4) push to BullMQ (outside transaction is OK)
    await animationQueue.add(
      'generate',
      { jobId: result.id },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );

    return { jobId: result.id, status: result.status };
  }
}