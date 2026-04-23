import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NotificationPlatform,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { FirebaseAdminService } from 'src/auth/firebase-admin.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { SendProductUpdateDto } from './dto/send-product-update.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseAdmin: FirebaseAdminService,
  ) {}

  async registerDevice(userId: string, dto: RegisterDeviceDto) {
    const token = dto.token.trim();
    if (!token) {
      throw new BadRequestException('FCM token is required');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        pushNotificationsEnabled: true,
        productUpdatesEnabled: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const nextPushEnabled =
      dto.pushNotificationsEnabled ?? user.pushNotificationsEnabled;
    const nextProductUpdatesEnabled =
      dto.productUpdatesEnabled ?? user.productUpdatesEnabled;

    if (
      dto.pushNotificationsEnabled !== undefined ||
      dto.productUpdatesEnabled !== undefined
    ) {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          ...(dto.pushNotificationsEnabled !== undefined
            ? { pushNotificationsEnabled: dto.pushNotificationsEnabled }
            : {}),
          ...(dto.productUpdatesEnabled !== undefined
            ? { productUpdatesEnabled: dto.productUpdatesEnabled }
            : {}),
        },
      });
    }

    const device = await this.prisma.notificationDevice.upsert({
      where: {
        fcmToken: token,
      },
      create: {
        userId,
        fcmToken: token,
        platform: dto.platform ?? NotificationPlatform.UNKNOWN,
        appVersion: dto.appVersion?.trim() || null,
        deviceModel: dto.deviceModel?.trim() || null,
        pushEnabled: nextPushEnabled,
        productUpdatesEnabled: nextProductUpdatesEnabled,
        lastSeenAt: new Date(),
      },
      update: {
        userId,
        platform: dto.platform ?? NotificationPlatform.UNKNOWN,
        appVersion: dto.appVersion?.trim() || null,
        deviceModel: dto.deviceModel?.trim() || null,
        pushEnabled: nextPushEnabled,
        productUpdatesEnabled: nextProductUpdatesEnabled,
        lastSeenAt: new Date(),
        invalidatedAt: null,
        lastError: null,
      },
      select: {
        id: true,
        fcmToken: true,
        platform: true,
        appVersion: true,
        deviceModel: true,
        pushEnabled: true,
        productUpdatesEnabled: true,
        lastSeenAt: true,
        updatedAt: true,
      },
    });

    return {
      device,
      preferences: {
        pushNotificationsEnabled: nextPushEnabled,
        productUpdatesEnabled: nextProductUpdatesEnabled,
      },
    };
  }

  async unregisterDevice(userId: string, token: string) {
    const deleted = await this.prisma.notificationDevice.deleteMany({
      where: {
        userId,
        fcmToken: token,
      },
    });

    if (deleted.count === 0) {
      throw new NotFoundException('Device token not found');
    }

    return {
      message: 'Device token removed',
    };
  }

  async getNotificationPreferences(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        pushNotificationsEnabled: true,
        productUpdatesEnabled: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateNotificationPreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    if (
      dto.pushNotificationsEnabled === undefined &&
      dto.productUpdatesEnabled === undefined
    ) {
      throw new BadRequestException('No notification preference fields provided');
    }

    const data = {
      ...(dto.pushNotificationsEnabled !== undefined
        ? { pushNotificationsEnabled: dto.pushNotificationsEnabled }
        : {}),
      ...(dto.productUpdatesEnabled !== undefined
        ? { productUpdatesEnabled: dto.productUpdatesEnabled }
        : {}),
    };

    const user = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        pushNotificationsEnabled: true,
        productUpdatesEnabled: true,
      },
    });

    await this.prisma.notificationDevice.updateMany({
      where: {
        userId,
        invalidatedAt: null,
      },
      data: {
        ...(dto.pushNotificationsEnabled !== undefined
          ? { pushEnabled: dto.pushNotificationsEnabled }
          : {}),
        ...(dto.productUpdatesEnabled !== undefined
          ? { productUpdatesEnabled: dto.productUpdatesEnabled }
          : {}),
      },
    });

    return user;
  }

  async sendProductUpdate(
    actor: { id: string; role: UserRole },
    dto: SendProductUpdateDto,
  ) {
    this.assertCanSendCampaign(actor.role);

    const campaign = await this.prisma.notificationCampaign.create({
      data: {
        type: 'PRODUCT_UPDATE',
        title: dto.title.trim(),
        body: dto.body.trim(),
        imageUrl: dto.imageUrl ?? null,
        deepLink: dto.deepLink ?? null,
        data: dto.data ? (dto.data as Prisma.InputJsonValue) : undefined,
        status: 'PENDING',
        createdByUserId: actor.id,
      },
    });

    const devices = await this.prisma.notificationDevice.findMany({
      where: {
        invalidatedAt: null,
        pushEnabled: true,
        productUpdatesEnabled: true,
        user: {
          status: UserStatus.ACTIVE,
          pushNotificationsEnabled: true,
          productUpdatesEnabled: true,
        },
      },
      select: {
        fcmToken: true,
      },
      distinct: ['fcmToken'],
    });

    if (devices.length === 0) {
      const updatedCampaign = await this.prisma.notificationCampaign.update({
        where: { id: campaign.id },
        data: {
          status: 'NO_RECIPIENTS',
        },
      });

      return {
        campaign: updatedCampaign,
        message: 'No opted-in devices found for this product update',
      };
    }

    const tokens = devices.map((device) => device.fcmToken);
    const invalidTokens = new Set<string>();
    let sentCount = 0;
    let failedCount = 0;

    try {
      for (const batch of this.chunk(tokens, 500)) {
        const response =
          await this.firebaseAdmin.getMessagingClient().sendEachForMulticast({
            tokens: batch,
            notification: {
              title: dto.title.trim(),
              body: dto.body.trim(),
              ...(dto.imageUrl ? { imageUrl: dto.imageUrl } : {}),
            },
            data: this.buildMessageData(dto),
            android: {
              priority: 'high',
              notification: dto.imageUrl
                ? { imageUrl: dto.imageUrl }
                : undefined,
            },
            apns: {
              payload: {
                aps: {
                  sound: 'default',
                },
              },
              fcmOptions: dto.imageUrl
                ? {
                    imageUrl: dto.imageUrl,
                  }
                : undefined,
            },
            webpush: dto.imageUrl
              ? {
                  notification: {
                    image: dto.imageUrl,
                  },
                }
              : undefined,
          });

        sentCount += response.successCount;
        failedCount += response.failureCount;

        response.responses.forEach((result, index) => {
          if (!result.success && this.isInvalidFcmTokenError(result.error?.code)) {
            invalidTokens.add(batch[index]);
          }
        });
      }
    } catch (error) {
      await this.prisma.notificationCampaign.update({
        where: { id: campaign.id },
        data: {
          sentCount,
          failedCount: tokens.length,
          invalidTokenCount: invalidTokens.size,
          status: 'FAILED',
        },
      });

      throw new BadGatewayException(
        error instanceof Error
          ? `Failed to send product update: ${error.message}`
          : 'Failed to send product update',
      );
    }

    if (invalidTokens.size > 0) {
      await this.prisma.notificationDevice.updateMany({
        where: {
          fcmToken: {
            in: Array.from(invalidTokens),
          },
        },
        data: {
          invalidatedAt: new Date(),
          lastError: 'INVALID_FCM_TOKEN',
        },
      });
    }

    const status =
      failedCount === 0 ? 'COMPLETED' : sentCount > 0 ? 'PARTIAL' : 'FAILED';

    const updatedCampaign = await this.prisma.notificationCampaign.update({
      where: { id: campaign.id },
      data: {
        sentCount,
        failedCount,
        invalidTokenCount: invalidTokens.size,
        status,
      },
    });

    return {
      campaign: updatedCampaign,
      targetedDevices: tokens.length,
      sentCount,
      failedCount,
      invalidTokenCount: invalidTokens.size,
    };
  }
  
  
  private assertCanSendCampaign(role: UserRole) {
    if (role !== UserRole.ADMIN && role !== UserRole.SUPPORT) {
      throw new ForbiddenException('Only admins can send product updates');
    }
  }

  private buildMessageData(dto: SendProductUpdateDto): Record<string, string> {
    const data: Record<string, string> = {
      type: 'product_update',
    };

    if (dto.deepLink) {
      data.deepLink = dto.deepLink;
    }

    if (dto.data) {
      Object.entries(dto.data).forEach(([key, value]) => {
        if (value === undefined) {
          return;
        }

        data[key] =
          typeof value === 'string' ? value : JSON.stringify(value);
      });
    }

    return data;
  }

  private isInvalidFcmTokenError(code?: string) {
    return (
      code === 'messaging/invalid-registration-token' ||
      code === 'messaging/registration-token-not-registered'
    );
  }

  private chunk<T>(items: T[], size: number) {
    const chunks: T[][] = [];

    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }

    return chunks;
  }
}
