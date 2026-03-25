
// art.service.ts
import {
  BadGatewayException,
  Injectable,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { animationQueue } from 'src/queue/animation.queue';
import { Plan } from '@prisma/client';
import { UnAuthorizedArtsDTO } from './dto/unauthorized-art.dto';
import { callSeedance, SeedanceApiError } from 'src/seedance/seedance.client';

@Injectable()
export class ArtService {
  constructor(
    private prisma: PrismaService,
    private cloudinary: CloudinaryService,
  ) { }

  private readonly DAILY_FREE_LIMIT = 3;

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
    if (!file.buffer) {
      throw new BadRequestException('File buffer is missing');
    }

    // Upload first so the DB transaction stays short and does not expire.
    const uploaded = await this.cloudinary.uploadBuffer({
      buffer: file.buffer,
      folder: 'drawings',
      resource_type: 'image',
    });

    let result: { id: string; status: string };

    try {
      // Keep only quota checks and DB writes inside the transaction.
      result = await this.prisma.$transaction(async (tx) => {
        await this.enforceDailyQuota(tx as any, userId);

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

        return tx.job.create({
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
      });
    } catch (error) {
      await this.cloudinary.destroyAsset(uploaded.publicId, 'image').catch(() => {
        // Best-effort cleanup; preserve the original database error.
      });
      throw error;
    }

    // 4) push to BullMQ (outside transaction is OK)
    await animationQueue.add(
      'generate',
      { jobId: result.id },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );

    return { jobId: result.id, status: result.status };
  }

  async UnAuthorizedcreate(
    file: Express.Multer.File,
    dto: UnAuthorizedArtsDTO,
  ) {
    this.validateImageFile(file);

    const reservation = await this.reserveAnonymousAttempt(dto);

    try {
      const { taskId, videoUrl } = await callSeedance({
        imageUrl: this.buildDataUrl(file),
        durationMs: 6000,
        model:
          process.env.SEEDANCE_GUEST_MODEL || 'seedance-1-0-lite-i2v-250428',
      });

      return {
        taskId,
        status: 'COMPLETED',
        videoUrl,
        guest: true,
        persisted: false,
      };
    } catch (error) {
      await this.releaseAnonymousAttempt(reservation.usageId);
      throw this.toGuestGenerationException(error);
    }
  }

  private validateImageFile(file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No image provided');
    }

    if (!file.mimetype?.startsWith('image/')) {
      throw new BadRequestException('Only image uploads are allowed');
    }

    if (!file.buffer) {
      throw new BadRequestException('File buffer is missing');
    }
  }

  private buildDataUrl(file: Express.Multer.File): string {
    return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
  }

  private async reserveAnonymousAttempt(dto: UnAuthorizedArtsDTO) {
    return this.prisma.$transaction(async (tx) => {
      let device = await tx.devices.findFirst({
        where: {
          deviceId: dto.DeviceId,
        },
        select: {
          id: true,
          deviceId: true,
          macId: true,
          ipAddress: true,
        },
      });

      if (!device) {
        device = await tx.devices.create({
          data: {
            deviceId: dto.DeviceId,
            macId: dto.MacAddress,
            ipAddress: dto.IpAddress,
          },
          select: {
            id: true,
            deviceId: true,
            macId: true,
            ipAddress: true,
          },
        });
      }

      if (device.macId !== dto.MacAddress || device.ipAddress !== dto.IpAddress) {
        throw new ForbiddenException('Device details do not match');
      }

      let usage = await tx.featureUsage.findFirst({
        where: {
          device_id: device.id,
        },
        select: {
          id: true,
          art: true,
          limit: true,
        },
      });

      if (!usage) {
        usage = await tx.featureUsage.create({
          data: {
            device_id: device.id,
            art: 0,
            limit: 1,
          },
          select: {
            id: true,
            art: true,
            limit: true,
          },
        });
      }

      const reserved = await tx.featureUsage.updateMany({
        where: {
          id: usage.id,
          art: {
            lt: usage.limit,
          },
        },
        data: {
          art: {
            increment: 1,
          },
        },
      });

      if (reserved.count === 0) {
        throw new ForbiddenException(
          'Free guest animation already used. Please log in to continue.',
        );
      }

      return {
        deviceId: device.id,
        usageId: usage.id,
      };
    });
  }

  private async releaseAnonymousAttempt(usageId: string) {
    await this.prisma.featureUsage.updateMany({
      where: {
        id: usageId,
        art: {
          gt: 0,
        },
      },
      data: {
        art: {
          decrement: 1,
        },
      },
    });
  }

  private toGuestGenerationException(error: unknown) {
    if (error instanceof SeedanceApiError) {
      if (error.code === 'ModelNotOpen') {
        const guestModel =
          process.env.SEEDANCE_GUEST_MODEL || 'seedance-1-0-lite-i2v-250428';

        return new ServiceUnavailableException(
          `Guest animation model "${guestModel}" is not activated in BytePlus Ark Console.`,
        );
      }

      return new BadGatewayException(error.message);
    }

    return error;
  }
}
