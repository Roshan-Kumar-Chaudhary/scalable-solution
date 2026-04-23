import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SuperAdminAuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategy';

@Module({
  imports: [JwtModule.register({}), PrismaModule],
  providers: [SuperAdminAuthService, JwtStrategy],
  controllers: [AuthController],
})
export class SuperAuthModule {}
