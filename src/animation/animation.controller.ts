import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { User } from '@prisma/client';
import { GetUser, Public } from 'src/auth/decorator';
import { JwtGuard } from 'src/auth/guard/jwt.guard';
import { ArtUploadInterceptor } from 'src/common/art-upload.interceptors';
import { GuestTaskStatusDto } from 'src/art/dto/guest-task-status.dto';
import { ArtService } from 'src/art/art.service';
import { CreateAnimationOptionsDto } from './dto/create-animation-options.dto';
import { UnauthorizedAnimationDto } from './dto/unauthorized-animation.dto';

@Controller('animation')
export class AnimationController {
  constructor(private readonly artService: ArtService) {}

  @Public()
  @Get('capabilities')
  getCapabilities(@Query('tier') tier?: string) {
    return this.artService.getAnimationCapabilities(tier);
  }

  @Post('create')
  @UseInterceptors(ArtUploadInterceptor())
  @UseGuards(JwtGuard)
  async create(
    @UploadedFiles()
    files: {
      media?: Express.Multer.File[];
      referenceMedia?: Express.Multer.File[];
    },
    @Body() dto: CreateAnimationOptionsDto,
    @GetUser() user: User,
  ) {
    return this.artService.createAnimationWithMedia(
      user,
      dto,
      files.media?.[0],
      files.referenceMedia?.[0],
    );
  }

  @Post(['guest-create', 'anauthorized-create'])
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @UseInterceptors(ArtUploadInterceptor())
  async createGuest(
    @UploadedFiles()
    files: {
      media?: Express.Multer.File[];
      referenceMedia?: Express.Multer.File[];
    },
    @Body() dto: UnauthorizedAnimationDto,
  ) {
    return this.artService.createGuestAnimation(
      files.media?.[0],
      dto,
      files.referenceMedia?.[0],
    );
  }

  @Get('guest-status/:taskId')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async getGuestStatus(@Param('taskId') taskId: string, @Query() dto: GuestTaskStatusDto) {
    return this.artService.getGuestTaskStatus(taskId, dto);
  }
}
