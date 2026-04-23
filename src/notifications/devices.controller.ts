import { Controller, Delete, Param, Post, Body, UseGuards } from '@nestjs/common';
import { GetUser } from 'src/auth/decorator';
import { JwtGuard } from 'src/auth/guard';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { NotificationsService } from './notifications.service';

@Controller('devices')
@UseGuards(JwtGuard)
export class DevicesController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post('register')
  registerDevice(
    @GetUser() user: { id: string },
    @Body() dto: RegisterDeviceDto,
  ) {
    return this.notificationsService.registerDevice(user.id, dto);
  }

  @Delete(':token')
  unregisterDevice(
    @GetUser() user: { id: string },
    @Param('token') token: string,
  ) {
    return this.notificationsService.unregisterDevice(user.id, token);
  }
}
