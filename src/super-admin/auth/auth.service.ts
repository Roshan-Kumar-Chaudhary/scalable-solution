import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon from 'argon2';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { JobStatus, Prisma, UserRole, UserStatus } from '@prisma/client';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { PrismaService } from 'src/prisma/prisma.service';
import { AuthDto } from './dto';
import { randomUUID } from 'crypto';

type AuthTokens = {
  access_token: string;
  refresh_token: string;
};

type JwtAuthPayload = {
  sub: string;
  email: string;
  role: UserRole;
  sid?: string;
};

@Injectable()
export class SuperAdminAuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
  ) { }


  async signup(dto: AuthDto, actorRole: UserRole): Promise<AuthTokens> {
    if (actorRole !== UserRole.ADMIN) {
      throw new ForbiddenException('Only admins can create admin accounts');
    }

    const email = dto.email.trim().toLowerCase();
    const hash = await argon.hash(dto.password);

    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash: hash,
          role: UserRole.ADMIN,
          status: UserStatus.ACTIVE,
        },
      });

      return this.issueTokens(user.id, user.email, user.role);
    } catch (error) {
      if (error instanceof PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ForbiddenException('Credentials taken');
        }
      }

      throw error;
    }
  }


  async signin(dto: AuthDto): Promise<AuthTokens> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: {
        email,
      },
    });

    if (!user) {
      throw new ForbiddenException('Credentials invalid');
    }

    if (!user.passwordHash) {
      throw new ForbiddenException(
        'This account uses Google sign-in. Please continue with Google.',
      );
    }

    const passwordMatches = await argon.verify(user.passwordHash, dto.password);
    if (!passwordMatches) {
      throw new ForbiddenException('Credentials invalid');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User is inactive');
    }

    if (user.role !== UserRole.ADMIN && user.role !== UserRole.SUPPORT) {
      throw new ForbiddenException('Admin access required');
    }

    return this.issueTokens(user.id, user.email, user.role);
  }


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

  
  private async issueTokens(
    userId: string,
    email: string,
    role: UserRole,
  ): Promise<AuthTokens> {
    const jwtSecret = this.config.getOrThrow<string>('JWT_SECRET');
    const jwtRefreshSecret =
      this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const placeholderHash = await bcrypt.hash(randomUUID(), 10);

    const session = await this.prisma.userSession.create({
      data: {
        userId,
        refreshTokenHash: placeholderHash,
        expiresAt,
      },
    });

    try {
      const payload: JwtAuthPayload = {
        sub: userId,
        email,
        role,
        sid: session.id.toString(),
      };

      const access_token = await this.jwt.signAsync(payload, {
        secret: jwtSecret,
        expiresIn: '15m',
      });

      const refresh_token = await this.jwt.signAsync(payload, {
        secret: jwtRefreshSecret,
        expiresIn: '7d',
      });

      const refreshTokenHash = await bcrypt.hash(refresh_token, 10);

      await this.prisma.userSession.update({
        where: {
          id: session.id,
        },
        data: {
          refreshTokenHash,
        },
      });

      return {
        access_token,
        refresh_token,
      };
    } catch (error) {
      await this.prisma.userSession.delete({
        where: {
          id: session.id,
        },
      });
      throw error;
    }
  }

}
