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
import { GetUser, Public } from 'src/auth/decorator';
import { JwtGuard } from 'src/auth/guard/jwt.guard';
import { ArtUploadInterceptor } from 'src/common/art-upload.interceptors';
import { User } from '@prisma/client';
import { ArtService } from './art.service';
import { UnAuthorizedArtsDTO } from './dto/unauthorized-art.dto';
import { CreateArtOptionsDto } from './dto/art-toption.dto';
import { GuestTaskStatusDto } from './dto/guest-task-status.dto';

@Controller('art')
export class ArtController {
  constructor(private readonly artService: ArtService) { }

  @Public()
  @Get('capabilities')
  getCapabilities(@Query('tier') tier?: string) {
    return this.artService.getCreationCapabilities(tier);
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
    @Body() dto: CreateArtOptionsDto,
    @GetUser() user: User,
  ) {
    return this.artService.createArtWithMedia(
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
  async UnAuthorizedcreate(
    @UploadedFiles()
    files: {
      media?: Express.Multer.File[];
      referenceMedia?: Express.Multer.File[];
    },
    @Body() dto: UnAuthorizedArtsDTO,
  ) {
    return this.artService.UnAuthorizedcreate(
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


  @Get('guest-quota')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async getGuestQuota(@Query() dto: GuestTaskStatusDto) {
    return this.artService.getGuestQuota(dto);
  }

  

}
