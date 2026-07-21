import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { JobStatus, Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { UpdateProfileDto } from 'src/auth/dto/update-profile.dto';

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) { }

  async getMe(userId: string, sessionId: string) {
    const publishedJobWhere: Prisma.JobWhereInput = {
      userId,
      isPublic: true,
      sharedAt: { not: null },
      status: JobStatus.COMPLETED,
      outputFileId: { not: null },
    };

    const [user, totalPosts, totalPublishedPosts, publishedEngagement] =
      await this.prisma.$transaction([
        this.prisma.user.findUnique({
          where: {
            id: userId,
          },
          select: {
            id: true,
            email: true,
            firebaseUid: true,
            role: true,
            status: true,
            name: true,
            avatarUrl: true,
            location: true,
            latitude: true,
            longitude: true,
            creditBalance: true,
            plan: true,
            dailyUsed: true,
            dailyResetAt: true,
            pushNotificationsEnabled: true,
            productUpdatesEnabled: true,
            stripeCustomerId: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        this.prisma.job.count({
          where: { userId },
        }),
        this.prisma.job.count({
          where: publishedJobWhere,
        }),
        this.prisma.job.aggregate({
          where: publishedJobWhere,
          _sum: {
            likeCount: true,
            viewCount: true,
          },
        }),
      ]);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      ...user,
      sessionId,
      totalPosts,
      totalPublishedPosts,
      totalLikes: publishedEngagement._sum.likeCount ?? 0,
      totalViews: publishedEngagement._sum.viewCount ?? 0,
    };
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    if (dto.name !== undefined && !dto.name.trim()) {
      throw new BadRequestException('Name cannot be empty');
    }

    const data = {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.location !== undefined ? { location: dto.location.trim() } : {}),
      ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
      ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
    };

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No profile fields provided');
    }

    return this.prisma.user.update({
      where: {
        id: userId,
      },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        location: true,
        latitude: true,
        longitude: true,
        role: true,
        status: true,
        plan: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }


  // async getUserStats(userId: string) {
  //   const totalJobs = await this.prisma.job.count({
  //     where: { userId },
  //   });
  // }
}
