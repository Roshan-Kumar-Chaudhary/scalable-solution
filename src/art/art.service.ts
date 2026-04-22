import {
  BadGatewayException,
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { animationQueue } from 'src/queue/animation.queue';
import { Plan, Prisma, User } from '@prisma/client';
import { CreateArtOptionsDto } from './dto/art-toption.dto';
import { UnAuthorizedArtsDTO } from './dto/unauthorized-art.dto';
import { GuestTaskStatusDto } from './dto/guest-task-status.dto';
import {
  createSeedanceTask,
  getSeedanceTaskStatus,
  SeedanceApiError,
} from 'src/seedance/seedance.client';

type CreationTier = 'GUEST' | 'FREE' | 'PREMIUM';

type NormalizedCreationOptions = {
  tier: CreationTier;
  prompt: string | null;
  durationMs: number;
  resolution: '480p' | '720p' | '1080p';
  quantity: 1;
  audioEnabled: boolean;
  referenceImageUrl?: string;
  model: string;
};

type AnonymousDeviceIdentity = Pick<
  UnAuthorizedArtsDTO,
  'DeviceId' | 'MacAddress' | 'IpAddress'
>;

@Injectable()
export class ArtService {
  constructor(
    private prisma: PrismaService,
    private cloudinary: CloudinaryService,
  ) {}

  private readonly DAILY_FREE_LIMIT = 3;
  private readonly FREE_PROMPT_MAX_LENGTH = 160;
  private readonly PREMIUM_PROMPT_MAX_LENGTH = 1000;
  private readonly FREE_ALLOWED_DURATIONS = [3000, 4000];
  private readonly PREMIUM_ALLOWED_DURATIONS = [3000, 4000, 5000, 6000];
  private readonly FREE_ALLOWED_RESOLUTIONS: Array<'480p'> = ['480p'];
  private readonly PREMIUM_ALLOWED_RESOLUTIONS: Array<
    '480p' | '720p' | '1080p'
  > = [
    '480p',
    '720p',
    '1080p',
  ];

  private startOfTodayUtc(): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  /**
   * Enforces daily quota for FREE users:
   * - resets dailyUsed at UTC midnight
   * - blocks if dailyUsed >= 3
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
        'Daily free limit reached (3/day). Upgrade for unlimited.',
      );
    }

    // Increment usage for FREE
    await tx.user.update({
      where: { id: userId },
      data: { dailyUsed: { increment: 1 } },
    });
  }

  getCreationCapabilities(tier?: string) {
    const normalizedTier = this.normalizeTier(tier);

    if (normalizedTier === 'PREMIUM') {
      return {
        tier: normalizedTier,
        durationsMs: this.PREMIUM_ALLOWED_DURATIONS,
        resolutions: this.PREMIUM_ALLOWED_RESOLUTIONS,
        audio: {
          allowed: true,
          minDurationMsWhenEnabled: 4000,
        },
        prompt: {
          allowed: true,
          maxLength: this.PREMIUM_PROMPT_MAX_LENGTH,
        },
        referenceImage: {
          allowed: true,
          maxCount: 1,
        },
        buildQuantity: {
          fixed: 1,
        },
      };
    }

    return {
      tier: normalizedTier,
      durationsMs: this.FREE_ALLOWED_DURATIONS,
      resolutions: this.FREE_ALLOWED_RESOLUTIONS,
      audio: {
        allowed: false,
      },
      prompt: {
        allowed: true,
        maxLength: this.FREE_PROMPT_MAX_LENGTH,
      },
      referenceImage: {
        allowed: false,
        maxCount: 0,
      },
      buildQuantity: {
        fixed: 1,
      },
    };
  }

  async createArtWithMedia(
    user: Pick<User, 'id' | 'plan'>,
    dto: CreateArtOptionsDto,
    file?: Express.Multer.File,
    referenceFile?: Express.Multer.File,
  ) {
    const mediaFile = this.validateImageFile(file);

    if (referenceFile) {
      this.validateReferenceImageFile(referenceFile);
    }

    const options = this.normalizeCreationOptions(
      user.plan === Plan.PRO || user.plan === Plan.ENTERPRISE
        ? 'PREMIUM'
        : 'FREE',
      dto,
      Boolean(referenceFile),
    );

    // Upload first so the DB transaction stays short and does not expire.
    const uploaded = await this.cloudinary.uploadBuffer({
      buffer: mediaFile.buffer,
      folder: 'drawings',
      resource_type: 'image',
    });
    let uploadedReference:
      | {
          secureUrl: string;
          publicId: string;
          bytes: number;
          format?: string;
        }
      | undefined;

    if (referenceFile) {
      uploadedReference = await this.cloudinary.uploadBuffer({
        buffer: referenceFile.buffer,
        folder: 'reference-drawings',
        resource_type: 'image',
      });
      options.referenceImageUrl = uploadedReference.secureUrl;
    }

    let result: { id: string; status: string };

    try {
      // Keep only quota checks and DB writes inside the transaction.
      result = await this.prisma.$transaction(async (tx) => {
        await this.enforceDailyQuota(tx as any, user.id);

        const drawing = await tx.fileObject.create({
          data: {
            userId: user.id,
            kind: 'DRAWING',
            status: 'READY',
            bucket: 'cloudinary',
            key: uploaded.publicId,
            url: uploaded.secureUrl,
            mimeType: mediaFile.mimetype,
            sizeBytes: BigInt(uploaded.bytes),
          },
        });

        return tx.job.create({
          data: {
            userId: user.id,
            drawingFileId: drawing.id,
            status: 'QUEUED',
            providerName: 'SEEDANCE',
            motionPreset: `custom_${options.durationMs / 1000}s`,
            durationMs: options.durationMs,
            fps: 24,
            watermark: true,
            prompt: options.prompt,
            providerMeta: {
              resolution: options.resolution,
              quantity: options.quantity,
              audioEnabled: options.audioEnabled,
              referenceImageUrl: options.referenceImageUrl ?? null,
              tier: options.tier,
              model: options.model,
            } satisfies Prisma.InputJsonValue,
          },
          select: { id: true, status: true },
        });
      });
    } catch (error) {
      await this.cloudinary
        .destroyAsset(uploaded.publicId, 'image')
        .catch(() => {
          // Best-effort cleanup; preserve the original database error.
        });
      if (uploadedReference) {
        await this.cloudinary
          .destroyAsset(uploadedReference.publicId, 'image')
          .catch(() => {
            // Best-effort cleanup; preserve the original database error.
          });
      }
      throw error;
    }

    // 4) push to BullMQ (outside transaction is OK)
    await animationQueue.add(
      'generate',
      { jobId: result.id },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );

    return {
      jobId: result.id,
      status: result.status,
      options: this.toPublicOptions(options),
    };
  }

  async UnAuthorizedcreate(
    file: Express.Multer.File | undefined,
    dto: UnAuthorizedArtsDTO,
    referenceFile?: Express.Multer.File,
  ) {
    const mediaFile = this.validateImageFile(file);
    if (referenceFile) {
      throw new BadRequestException(
        'Reference image is only available for premium users',
      );
    }

    const options = this.normalizeCreationOptions('GUEST', dto, false);

    const reservation = await this.reserveAnonymousAttempt(dto);

    try {
      const taskId = await createSeedanceTask({
        imageUrl: this.buildDataUrl(mediaFile),
        durationMs: options.durationMs,
        prompt: options.prompt ?? undefined,
        resolution: options.resolution,
        model: options.model,
        quantity: 1,
      });

      await this.prisma.guestArtTask.create({
        data: {
          providerTaskId: taskId,
          deviceId: reservation.deviceId,
          featureUsageId: reservation.usageId,
          prompt: options.prompt,
          durationMs: options.durationMs,
          resolution: options.resolution,
          model: options.model,
          status: 'PROCESSING',
          providerStatus: 'SUBMITTED',
        },
      });

      return {
        taskId,
        status: 'PROCESSING',
        videoUrl: null,
        guest: true,
        persisted: true,
        pollUrl: `/art/guest-status/${taskId}`,
        options: this.toPublicOptions(options),
      };
    } catch (error) {
      await this.releaseAnonymousAttempt(reservation.usageId);
      throw this.toGuestGenerationException(error);
    }
  }

  async getGuestTaskStatus(taskId: string, dto: GuestTaskStatusDto) {
    const device = await this.getAnonymousDevice(dto);
    const task = await this.prisma.guestArtTask.findFirst({
      where: {
        providerTaskId: taskId,
        deviceId: device.id,
      },
    });

    if (!task) {
      throw new NotFoundException('Guest task not found');
    }

    if (task.status === 'COMPLETED' || task.status === 'FAILED') {
      return this.toPublicGuestTask(task);
    }

    let snapshot;

    try {
      snapshot = await getSeedanceTaskStatus(task.providerTaskId);
    } catch (error) {
      throw this.toGuestGenerationException(error);
    }

    if (snapshot.status === 'COMPLETED') {
      const updated = await this.prisma.guestArtTask.update({
        where: {
          providerTaskId: task.providerTaskId,
        },
        data: {
          status: 'COMPLETED',
          providerStatus: snapshot.providerStatus ?? undefined,
          videoUrl: snapshot.videoUrl,
          errorMessage: null,
          completedAt: new Date(),
          failedAt: null,
        },
      });

      return this.toPublicGuestTask(updated);
    }

    if (snapshot.status === 'FAILED') {
      const updated = await this.markGuestTaskFailed(
        task.providerTaskId,
        task.featureUsageId,
        this.stringifyGuestTaskError(snapshot.error),
        snapshot.providerStatus,
      );

      return this.toPublicGuestTask(updated);
    }

    const updated =
      snapshot.providerStatus && snapshot.providerStatus !== task.providerStatus
        ? await this.prisma.guestArtTask.update({
            where: {
              providerTaskId: task.providerTaskId,
            },
            data: {
              providerStatus: snapshot.providerStatus,
            },
          })
        : task;

    return this.toPublicGuestTask(updated);
  }

  private validateImageFile(file?: Express.Multer.File): Express.Multer.File {
    if (!file) {
      throw new BadRequestException('No image provided');
    }

    if (!file.mimetype?.startsWith('image/')) {
      throw new BadRequestException('Only image uploads are allowed');
    }

    if (!file.buffer) {
      throw new BadRequestException('File buffer is missing');
    }

    return file;
  }

  private validateReferenceImageFile(file: Express.Multer.File) {
    return this.validateImageFile(file);
  }

  private buildDataUrl(file: Express.Multer.File): string {
    return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
  }

  private normalizeTier(tier?: string): CreationTier {
    if (!tier) {
      return 'GUEST';
    }

    const normalizedTier = tier.trim().toUpperCase();

    if (
      normalizedTier === 'PRO' ||
      normalizedTier === 'ENTERPRISE' ||
      normalizedTier === 'PREMIUM'
    ) {
      return 'PREMIUM';
    }

    if (normalizedTier === 'FREE' || normalizedTier === 'FREEMIUM') {
      return 'FREE';
    }

    return 'GUEST';
  }

  private normalizeCreationOptions(
    tier: CreationTier,
    dto: CreateArtOptionsDto,
    hasReferenceImage: boolean,
  ): NormalizedCreationOptions {
    const isPremium = tier === 'PREMIUM';
    const promptMaxLength = isPremium
      ? this.PREMIUM_PROMPT_MAX_LENGTH
      : this.FREE_PROMPT_MAX_LENGTH;
    const prompt = dto.prompt?.trim() ? dto.prompt.trim() : null;

    if (prompt && prompt.length > promptMaxLength) {
      throw new BadRequestException(
        `Prompt must be ${promptMaxLength} characters or less for ${isPremium ? 'premium' : 'free'} users`,
      );
    }

    const durationMs = dto.durationMs ?? (isPremium ? 5000 : 3000);
    const allowedDurations = isPremium
      ? this.PREMIUM_ALLOWED_DURATIONS
      : this.FREE_ALLOWED_DURATIONS;

    if (!allowedDurations.includes(durationMs)) {
      throw new BadRequestException(
        `Allowed durations for ${isPremium ? 'premium' : 'free'} users are ${allowedDurations.map((value) => `${value / 1000}s`).join(', ')}`,
      );
    }

    const resolution = dto.resolution ?? '480p';
    const allowedResolutions = isPremium
      ? this.PREMIUM_ALLOWED_RESOLUTIONS
      : this.FREE_ALLOWED_RESOLUTIONS;

    if (!allowedResolutions.includes(resolution)) {
      throw new BadRequestException(
        `Allowed resolutions for ${isPremium ? 'premium' : 'free'} users are ${allowedResolutions.join(', ')}`,
      );
    }

    const audioEnabled = dto.audioEnabled ?? false;

    if (!isPremium && audioEnabled) {
      throw new BadRequestException(
        'Audio is only available for premium users',
      );
    }

    if (audioEnabled && durationMs < 4000) {
      throw new BadRequestException(
        'Audio-enabled videos must be at least 4 seconds long',
      );
    }

    if (!isPremium && hasReferenceImage) {
      throw new BadRequestException(
        'Reference image is only available for premium users',
      );
    }

    return {
      tier,
      prompt,
      durationMs,
      resolution,
      quantity: 1,
      audioEnabled,
      model: this.resolveModel({
        tier,
        audioEnabled,
        hasReferenceImage,
      }),
    };
  }

  private resolveModel(params: {
    tier: CreationTier;
    audioEnabled: boolean;
    hasReferenceImage: boolean;
  }) {
    if (params.tier === 'GUEST') {
      return (
        process.env.SEEDANCE_GUEST_MODEL ||
        process.env.SEEDANCE_MODEL ||
        'seedance-1-0-pro-fast-251015'
      );
    }

    if (params.audioEnabled) {
      return (
        process.env.SEEDANCE_PREMIUM_AUDIO_MODEL || 'seedance-1-5-pro-251215'
      );
    }

    if (params.hasReferenceImage) {
      return (
        process.env.SEEDANCE_PREMIUM_REFERENCE_MODEL ||
        'seedance-1-0-lite-i2v-250428'
      );
    }

    return process.env.SEEDANCE_MODEL || 'seedance-1-0-pro-fast-251015';
  }

  private toPublicOptions(options: NormalizedCreationOptions) {
    return {
      tier: options.tier,
      prompt: options.prompt,
      durationMs: options.durationMs,
      resolution: options.resolution,
      quantity: options.quantity,
      audioEnabled: options.audioEnabled,
      hasReferenceImage: Boolean(options.referenceImageUrl),
    };
  }

  private toPublicGuestTask(task: {
    providerTaskId: string;
    status: string;
    providerStatus: string | null;
    videoUrl: string | null;
    errorMessage: string | null;
    prompt: string | null;
    durationMs: number;
    resolution: string;
  }) {
    return {
      taskId: task.providerTaskId,
      status: task.status,
      providerStatus: task.providerStatus,
      videoUrl: task.videoUrl,
      error: task.errorMessage,
      guest: true,
      persisted: true,
      options: {
        tier: 'GUEST',
        prompt: task.prompt,
        durationMs: task.durationMs,
        resolution: task.resolution,
        quantity: 1,
        audioEnabled: false,
        hasReferenceImage: false,
      },
    };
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

      if (
        device.macId !== dto.MacAddress ||
        device.ipAddress !== dto.IpAddress
      ) {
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

  private async getAnonymousDevice(dto: AnonymousDeviceIdentity) {
    const device = await this.prisma.devices.findFirst({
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
      throw new NotFoundException('Guest device not found');
    }

    if (
      device.macId !== dto.MacAddress ||
      device.ipAddress !== dto.IpAddress
    ) {
      throw new ForbiddenException('Device details do not match');
    }

    return device;
  }

  private async markGuestTaskFailed(
    providerTaskId: string,
    usageId: string,
    errorMessage: string,
    providerStatus: string | null,
  ) {
    const now = new Date();
    const updated = await this.prisma.guestArtTask.updateMany({
      where: {
        providerTaskId,
        status: {
          notIn: ['COMPLETED', 'FAILED'],
        },
      },
      data: {
        status: 'FAILED',
        providerStatus: providerStatus ?? undefined,
        errorMessage,
        failedAt: now,
      },
    });

    if (updated.count > 0) {
      await this.releaseAnonymousAttempt(usageId);
    }

    const task = await this.prisma.guestArtTask.findUnique({
      where: {
        providerTaskId,
      },
    });

    if (!task) {
      throw new NotFoundException('Guest task not found');
    }

    return task;
  }

  private stringifyGuestTaskError(error: unknown) {
    if (typeof error === 'string' && error.trim()) {
      return error;
    }

    if (error instanceof Error && error.message) {
      return error.message;
    }

    if (error == null) {
      return 'Guest animation failed';
    }

    try {
      return JSON.stringify(error);
    } catch {
      return 'Guest animation failed';
    }
  }

  private toGuestGenerationException(error: unknown) {
    if (error instanceof SeedanceApiError) {
      if (error.code === 'ModelNotOpen') {
        const guestModel =
          process.env.SEEDANCE_GUEST_MODEL ||
          process.env.SEEDANCE_MODEL ||
          'seedance-1-0-pro-fast-251015';

        return new ServiceUnavailableException(
          `Guest animation model "${guestModel}" is not activated in BytePlus Ark Console.`,
        );
      }

      return new BadGatewayException(error.message);
    }

    return error;
  }
}
