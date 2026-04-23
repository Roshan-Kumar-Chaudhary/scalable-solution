import { Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AdminNotificationsController } from './admin-notifications.controller';
import { DevicesController } from './devices.controller';
import { NotificationPreferencesController } from './notification-preferences.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [
    DevicesController,
    NotificationPreferencesController,
    AdminNotificationsController,
  ],
  providers: [NotificationsService],
})
export class NotificationsModule {}
