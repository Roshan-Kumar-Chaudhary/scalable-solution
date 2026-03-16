
// art.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { animationQueue } from 'src/queue/animation.queue';
import { Plan } from '@prisma/client';
import { UnAuthorizedArtsDTO } from './dto/unauthorized-art.dto';

@Injectable()
export class ArtService {
  constructor(
    private prisma: PrismaService,
    private cloudinary: CloudinaryService,
  ) { }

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

  // async UnAuthorizedcreate(
  //   file: Express.Multer.File,
  //   dto: UnAuthorizedArtsDTO,
  // ) {
  //   if (!file) {
  //     throw new BadRequestException('No image provided');
  //   }

  //   if (!file.mimetype?.startsWith('image/')) {
  //     throw new BadRequestException('Only image uploads are allowed');
  //   }

  //   // Important:
  //   // file.buffer is available only when using memory storage.
  //   // If you are using multer-s3, this will fail.
  //   if (!file.buffer) {
  //     throw new BadRequestException(
  //       'File buffer is missing. Use memory storage or change upload logic.',
  //     );
  //   }

  //   const result = await this.prisma.$transaction(async (tx) => {
  //     // 1) Find device by dto.DeviceId
  //     const device = await tx.devices.findFirst({
  //       where: {
  //         deviceId: dto.DeviceId,
  //       },
  //       select: {
  //         id: true,
  //         deviceId: true,
  //         macId: true,
  //         ipAddress: true,
  //       },
  //     });

  //     if (!device) {
  //       throw new NotFoundException('Device not found');
  //     }

  //     // 2) Optional validation: ensure request matches stored device info
  //     // if (device.macId !== dto.MacAddress) {
  //     //   throw new BadRequestException('Mac address does not match device');
  //     // }

  //     // if (device.ipAddress !== dto.IpAddress) {
  //     //   throw new BadRequestException('IP address does not match device');
  //     // }

  //     // 3) Enforce usage quota
  //     await this.enforceUnAuthorizedDailyQuota(tx as any, device.id);

  //     // 4) Upload image to Cloudinary
  //     const uploaded = await this.cloudinary.uploadBuffer({
  //       buffer: file.buffer,
  //       folder: 'drawings',
  //       resource_type: 'image',
  //     });

  //     // 5) Create FileObject
  //     // Adjust fields here if your FileObject schema is different
  //     const drawing = await tx.fileObject.create({
  //       data: {
  //         kind: 'DRAWING',
  //         status: 'READY',
  //         bucket: 'cloudinary',
  //         key: uploaded.publicId,
  //         url: uploaded.secureUrl,
  //         mimeType: file.mimetype,
  //         sizeBytes: BigInt(uploaded.bytes),
  //         // add device relation here if your schema supports it
  //         // deviceId: device.id,
  //       },
  //     });

  //     // 6) Create Job
  //     // Adjust fields here if your Job schema is different
  //     const job = await tx.job.create({
  //       data: {
  //         drawingFileId: drawing.id,
  //         status: 'QUEUED',
  //         providerName: 'SEEDANCE',
  //         motionPreset: 'default_5s',
  //         durationMs: 6000,
  //         fps: 24,
  //         watermark: true,
  //         // add device relation here if your schema supports it
  //         // deviceId: device.id,
  //       },
  //       select: {
  //         id: true,
  //         status: true,
  //       },
  //     });

  //     return job;
  //   });

  //   // 7) Push to queue outside transaction
  //   await animationQueue.add(
  //     'generate',
  //     { jobId: result.id },
  //     {
  //       attempts: 3,
  //       backoff: { type: 'exponential', delay: 5000 },
  //     },
  //   );

  //   return {
  //     jobId: result.id,
  //     status: result.status,
  //   };
  // }

  // private async enforceUnAuthorizedDailyQuota(
  //   tx: PrismaService,
  //   deviceId: string,
  // ) {
  //   const usage = await tx.featureUsage.findFirst({
  //     where: {
  //       device_id: deviceId,
  //     },
  //     select: {
  //       id: true,
  //       art: true,
  //       limit: true,
  //     },
  //   });

  //   if (!usage) {
  //     throw new BadRequestException('Feature usage record not found');
  //   }

  //   if (usage.art >= usage.limit) {
  //     throw new BadRequestException(
  //       `Daily free limit reached (${usage.limit}/day).`,
  //     );
  //   }

  //   await tx.featureUsage.update({
  //     where: {
  //       id: usage.id,
  //     },
  //     data: {
  //       art: {
  //         increment: 1,
  //       },
  //     },
  //   });
  // }
}