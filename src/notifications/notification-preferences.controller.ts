import { Controller, Get, Patch, Body, UseGuards } from '@nestjs/common';
import { GetUser } from 'src/auth/decorator';
import { JwtGuard } from 'src/auth/guard';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { NotificationsService } from './notifications.service';

@Controller('me')
@UseGuards(JwtGuard)
export class NotificationPreferencesController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('notification-preferences')
  getPreferences(@GetUser() user: { id: string }) {
    return this.notificationsService.getNotificationPreferences(user.id);
  }

  @Patch('notification-preferences')
  updatePreferences(
    @GetUser() user: { id: string },
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    return this.notificationsService.updateNotificationPreferences(user.id, dto);
  }
}
