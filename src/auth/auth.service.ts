import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import * as argon from 'argon2';
import { UserRole, UserStatus } from '@prisma/client';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { FirebaseAdminService } from './firebase-admin.service';
import { AuthDto, GoogleAuthDto } from './dto';
import { EmailService } from 'src/email/email.service';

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
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private firebaseAdmin: FirebaseAdminService,
    private emailService: EmailService, // add this

  ) { }

  async signup(dto: AuthDto): Promise<AuthTokens> {
    const email = dto.email.trim().toLowerCase();
    const hash = await argon.hash(dto.password);

    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash: hash,
          role: UserRole.USER,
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

    return this.issueTokens(user.id, user.email, user.role);
  }

  async googleSignin(dto: GoogleAuthDto): Promise<AuthTokens> {
    const decodedToken = await this.firebaseAdmin.verifyGoogleIdToken(
      dto.id_token,
    );
    const email = decodedToken.email!.toLowerCase();
    const firebaseUid = decodedToken.uid;
    const name = decodedToken.name ?? null;
    const avatarUrl = decodedToken.picture ?? null;

    const [userByFirebaseUid, userByEmail] = await Promise.all([
      this.prisma.user.findUnique({
        where: {
          firebaseUid,
        },
      }),
      this.prisma.user.findUnique({
        where: {
          email,
        },
      }),
    ]);

    if (
      userByFirebaseUid &&
      userByEmail &&
      userByFirebaseUid.id !== userByEmail.id
    ) {
      throw new ConflictException(
        'This email is already linked to a different Google account',
      );
    }

    let user = userByFirebaseUid ?? userByEmail;

    if (user && user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User is inactive');
    }

    if (!user) {
      user = await this.prisma.user.create({
        data: {
          email,
          firebaseUid,
          name,
          avatarUrl,
          role: UserRole.USER,
          status: UserStatus.ACTIVE,
        },
      });
    } else {
      user = await this.prisma.user.update({
        where: {
          id: user.id,
        },
        data: {
          firebaseUid,
          name: user.name ?? name,
          avatarUrl: avatarUrl ?? user.avatarUrl,
        },
      });
    }

    return this.issueTokens(user.id, user.email, user.role);
  }

  async refreshTokenFromRawToken(refreshToken: string): Promise<AuthTokens> {
    const jwtRefreshSecret =
      this.config.getOrThrow<string>('JWT_REFRESH_SECRET');

    const payload = await this.jwt.verifyAsync<JwtAuthPayload>(refreshToken, {
      secret: jwtRefreshSecret,
    });

    const userId = payload.sub;
    const matchedSession = payload.sid
      ? await this.findSessionFromToken(userId, payload.sid, refreshToken)
      : await this.findLegacySessionFromToken(userId, refreshToken);

    if (!matchedSession) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User not found or inactive');
    }

    await this.prisma.userSession.delete({
      where: { id: matchedSession.id },
    });

    return this.issueTokens(user.id, user.email, user.role);
  }

  async logout(
    userId: string,
    sessionId: string,
  ): Promise<{ message: string }> {
    const deleted = await this.prisma.userSession.deleteMany({
      where: {
        id: this.parseSessionId(sessionId),
        userId,
      },
    });

    if (deleted.count === 0) {
      throw new UnauthorizedException('Session expired or revoked');
    }

    return {
      message: 'Logged out successfully',
    };
  }


  // forgot password functionality
  private readonly RESET_TOKEN_TTL_MINUTES = 3;

  async forgotPassword(rawEmail: string): Promise<{ message: string }> {
    const email = rawEmail.trim().toLowerCase();
    const genericResponse = {
      message:
        'If an account exists for that email, a password reset link has been sent.',
    };

    const user = await this.prisma.user.findUnique({ where: { email } });

    // Always return the same generic message whether or not the user
    // exists — otherwise this endpoint becomes a way to check which
    // emails are registered (user enumeration).
    if (!user || user.status !== UserStatus.ACTIVE) {
      return genericResponse;
    }

    // Google-only accounts have no passwordHash to reset.
    if (!user.passwordHash) {
      return genericResponse;
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashResetToken(rawToken);
    const expiresAt = new Date(
      Date.now() + this.RESET_TOKEN_TTL_MINUTES * 60 * 1000,
    );

    // Invalidate any previously issued reset links for this user.
    await this.prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    });

    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });

    await this.sendPasswordResetEmail(user.email, rawToken);

    return genericResponse;
  }


  async resetPassword(
    rawToken: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const tokenHash = this.hashResetToken(rawToken);

    const resetToken = await this.prisma.passwordResetToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!resetToken) {
      throw new BadRequestException('Invalid or expired reset link');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: resetToken.userId },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Invalid or expired reset link');
    }

    const passwordHash = await argon.hash(newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { usedAt: new Date() },
      }),
      // Force re-login everywhere after a password reset.
      this.prisma.userSession.deleteMany({ where: { userId: user.id } }),
    ]);

    return { message: 'Password has been reset successfully.' };
  }

  private hashResetToken(rawToken: string): string {
    // sha256 is fine here (not argon/bcrypt): this hashes a high-entropy
    // random token for fast equality lookup, not a low-entropy password.
    return createHash('sha256').update(rawToken).digest('hex');
  }


  private async sendPasswordResetEmail(
    email: string,
    rawToken: string,
  ): Promise<void> {
    const resetUrl = `${this.config.getOrThrow<string>('FRONTEND_URL')}/reset-password?token=${rawToken}`;
    await this.emailService.sendPasswordResetEmail(email, resetUrl);
  }


  private async findLegacySessionFromToken(
    userId: string,
    refreshToken: string,
  ): Promise<{ id: bigint } | null> {
    const sessions = await this.prisma.userSession.findMany({
      where: {
        userId,
        expiresAt: {
          gt: new Date(),
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    for (const session of sessions) {
      const matches = await bcrypt.compare(
        refreshToken,
        session.refreshTokenHash,
      );

      if (matches) {
        return { id: session.id };
      }
    }

    return null;
  }

  private async findSessionFromToken(
    userId: string,
    sessionId: string,
    refreshToken: string,
  ): Promise<{ id: bigint } | null> {
    const session = await this.prisma.userSession.findFirst({
      where: {
        id: this.parseSessionId(sessionId),
        userId,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!session) {
      return null;
    }

    const matches = await bcrypt.compare(refreshToken, session.refreshTokenHash);

    if (!matches) {
      return null;
    }

    return { id: session.id };
  }

  private parseSessionId(sessionId: string): bigint {
    try {
      return BigInt(sessionId);
    } catch {
      throw new UnauthorizedException('Invalid session');
    }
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
