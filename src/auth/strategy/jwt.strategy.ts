import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/prisma/prisma.service';
import { UserRole } from "@prisma/client";


@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
    constructor(config: ConfigService, private prisma: PrismaService) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            secretOrKey: config.get('JWT_SECRET')!,
        });
    }

    // This method is called automatically after token validation
    async validate(payload: { sub: string; email: string; role: UserRole }) {
        const user = await this.prisma.user.findUnique({
            where: {
                id: payload.sub
            }
        })
     if (!user) throw new UnauthorizedException("User not found");


        // return user
        const { passwordHash, ...userWithoutHash } = user;
        return userWithoutHash;

    }
}
