import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { PrismaModule } from './prisma/prisma.module';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { SuperAuthModule } from './super-admin/auth/auth.module';
import { ArtModule } from './art/art.module';
import { JobModule } from './job/job.module';
import { BullBoardModule } from './queue/bull/bullboard.module';
import { BillingModuleModule } from './billing-module/billing-module.module';
import { ErrorLogModule } from './error-log/error-log.module';
import { RequestLogModule } from './request-log/request-log.module';
import { NotificationsModule } from './notifications/notifications.module';
import { HealthController } from './health.controller';
import { HealthModule } from './health/health.module';
import { EmailModule } from './email/email.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    AuthModule,
    UserModule,
    PrismaModule,
    CloudinaryModule,
    SuperAuthModule,
    ArtModule,
    JobModule,
    BullBoardModule,
    BillingModuleModule,
    ErrorLogModule,
    RequestLogModule,
    NotificationsModule,
    HealthModule,
    EmailModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
