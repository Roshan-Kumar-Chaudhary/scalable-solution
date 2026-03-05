import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { AuthDto } from "./dto";
import * as argon from 'argon2';
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { UserRole,UserStatus } from "@prisma/client";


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
                    passwordHash: hash,
                    role: UserRole.USER,
                    status: UserStatus.ACTIVE,


                },
                select: {
                    id: true,
                    email: true,
                    role:true,
                    createdAt: true,

                },
            });

            // return user;
            return this.signToken(user.id, user.email, user.role);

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


    async signToken(userId: string, email: string, role: UserRole): Promise<{access_token:string}> {
        const payload = {
            sub: userId,
            email,
            role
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


    
    // Signin method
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
        const pwmMatches = await argon.verify(user.passwordHash, dto.password);

        //if password incorrect throw an exception
        if (!pwmMatches) throw new ForbiddenException('Credentials incorrect');

        // delete user.passwordHash;

        //send back user
        // return {
        //     id: user.id,
        //     email: user.email
        // }
        return this.signToken(user.id, user.email, user.role);
    }

}
