import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { AuthDto } from "./dto";
import * as argon from 'argon2';
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class AuthService {
    constructor(private prisma: PrismaService, private jwt: JwtService, private config: ConfigService) { }

    async signup(dto: AuthDto) {
        // Generate the hashed password
        const hash = await argon.hash(dto.password);

        try {
            // Save the new user in the database
            const user = await this.prisma.user.create({
                data: {
                    email: dto.email,
                    hash,
                },
                select: {
                    id: true,
                    email: true,
                    createdAt: true,
                },
            });

            // return user;
            return this.signToken(user.id, user.email);

        } catch (error) {
            //   console.error('Signup error:', error); // Log the error for debugging

            if (error instanceof PrismaClientKnownRequestError) {
                if (error.code === 'P2002') {
                    throw new ForbiddenException('Credentials taken');
                }
            }

            // Rethrow unknown errors
            throw error;
        }
    }

    async signin(dto: AuthDto) {

        //find user by email
        const user = await this.prisma.user.findUnique({
            where: {
                email: dto.email,
            },
        });

        //if user doesnot exist throw exception 
        if (!user) throw new ForbiddenException('Credentials Invalid');


        //compare password 
        const pwmMatches = await argon.verify(user.hash, dto.password);

        //if password incorrect throw an exception
        if (!pwmMatches) throw new ForbiddenException('Credentials incorrect');

        // delete user.hash;

        //send back user
        // return {
        //     id: user.id,
        //     email: user.email
        // }
        return this.signToken(user.id, user.email);
    }

    async signToken(userId: number, email: string): Promise<{access_token:string}> {
        const payload = {
            sub: userId,
            email
        }
        const secret = this.config.get('JWT_SECRET');

        const token = await  this.jwt.signAsync(
            payload, 
            {
            expiresIn: '15m',
            secret: secret
        });
        return {
            access_token: token,
        };
    }
}
