import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/prisma/prisma.service';
import { UserRole, UserStatus } from '@prisma/client';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'super-admin-jwt') {
  constructor(config: ConfigService, private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_SECRET')!,
    });
  }

  async validate(payload: {
    sub: string;
    email: string;
    role: UserRole;
    sid?: string;
  }) {
    if (!payload.sid) {
      throw new UnauthorizedException('Session invalid');
    }

    if (payload.role !== UserRole.ADMIN && payload.role !== UserRole.SUPPORT) {
      throw new UnauthorizedException('Admin access required');
    }

    const sessionId = this.parseSessionId(payload.sid);
    const session = await this.prisma.userSession.findFirst({
      where: {
        id: sessionId,
        userId: payload.sub,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!session) {
      throw new UnauthorizedException('Session expired or revoked');
    }

    const user = await this.prisma.user.findUnique({
      where: {
        id: payload.sub,
      },
    });

    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      (user.role !== UserRole.ADMIN && user.role !== UserRole.SUPPORT)
    ) {
      throw new UnauthorizedException('User not found');
    }

    const { passwordHash, ...userWithoutHash } = user;
    return {
      ...userWithoutHash,
      sessionId: session.id.toString(),
    };
  }

  private parseSessionId(sessionId: string): bigint {
    try {
      return BigInt(sessionId);
    } catch {
      throw new UnauthorizedException('Session invalid');
    }
  }
}
