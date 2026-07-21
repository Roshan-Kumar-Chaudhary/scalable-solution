import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GetUser } from 'src/auth/decorator';
import { JwtGuard } from 'src/auth/guard';
import { SendProductUpdateDto } from './dto/send-product-update.dto';
import { NotificationsService } from './notifications.service';

@Controller('admin/notifications')
@UseGuards(JwtGuard)
export class AdminNotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post('product-update')
  sendProductUpdate(
    @GetUser() user: { id: string; role: UserRole },
    @Body() dto: SendProductUpdateDto,
  ) {
    return this.notificationsService.sendProductUpdate(user, dto);
  }

  
}
