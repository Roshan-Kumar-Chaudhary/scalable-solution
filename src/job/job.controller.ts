// // jobs.controller.ts
// import { Controller, Get, Param, UseGuards } from '@nestjs/common';
// import { JwtGuard } from 'src/auth/guard/jwt.guard';
// import { PrismaService } from 'src/prisma/prisma.service';
// import { GetUser } from 'src/auth/decorator';

// @Controller('jobs')
// @UseGuards(JwtGuard)
// export class JobsController {
//   constructor(private prisma: PrismaService) {}

//   @Get(':id')
//   async getJob(@Param('id') id: string, @GetUser() user: any) {
//     const job = await this.prisma.job.findFirst({
//       where: { id, userId: user.id },
//       include: { outputFile: true },
//     });
//     return {
//       id: job?.id,
//       status: job?.status,
//       outputUrl: job?.outputFile?.url ?? null,
//       error: job?.errorMessage ?? null,
//     };
//   }

//   @Get()
//   async myJobs(@GetUser() user: any) {
//     const jobs = await this.prisma.job.findMany({
//       where: { userId: user.id },
//       orderBy: { createdAt: 'desc' },
//       include: { outputFile: true },
//       take: 50,
//     });
//     return jobs.map(j => ({
//       id: j.id,
//       status: j.status,
//       outputUrl: j.outputFile?.url ?? null,
//       createdAt: j.createdAt,
//     }));
//   }
// }

// src/job/job.controller.ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
  Req,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import * as multer from 'multer';
import { GetUser } from 'src/auth/decorator';
import { JwtGuard, OptionalJwtGuard } from 'src/auth/guard';
import { CreateTestJobDto } from './dto/create-test-job.dto';
import { JobService } from './job.service';
import { ListPublishedJobsDto } from './dto/list-published-jobs.dto';
import { UpdateJobShareDto } from './dto/update-job-share.dto';
import { ListGalleryDto } from './dto/list-gallery.dto';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobService: JobService) {}

  @UseGuards(JwtGuard)
  @Post('test-upload')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'video', maxCount: 1 },
        { name: 'drawing', maxCount: 1 },
      ],
      {
        storage: multer.memoryStorage(),
        limits: { fileSize: 100 * 1024 * 1024 },
        fileFilter: (_req, file, cb) => {
          const isImage = file.fieldname === 'drawing' && file.mimetype.startsWith('image/');
          const isVideo = file.fieldname === 'video' && file.mimetype.startsWith('video/');

          if (!isImage && !isVideo) {
            return cb(
              new Error('Use an image file for drawing and a video file for video'),
              false,
            );
          }

          cb(null, true);
        },
      },
    ),
  )
  async createTestUpload(
    @UploadedFiles()
    files: {
      video?: Express.Multer.File[];
      drawing?: Express.Multer.File[];
    },
    @Body() dto: CreateTestJobDto,
    @GetUser() user: { id: string },
  ) {
    return this.jobService.createTestUploadJob(user.id, dto, {
      video: files.video?.[0],
      drawing: files.drawing?.[0],
    });
  }

  @UseGuards(OptionalJwtGuard)
  @Get('gallery')
  async gallery(
    @Query() query: ListGalleryDto,
    @Req() req: Request,
  ) {
    const viewer = req.user as { id: string } | undefined;
    return this.jobService.listPublicJobs(query, viewer?.id);
  }

  @UseGuards(OptionalJwtGuard)
  @Get('gallery/new')
  async newestGallery(
    @Query() query: ListGalleryDto,
    @Req() req: Request,
  ) {
    const viewer = req.user as { id: string } | undefined;
    return this.jobService.listNewestPublicJobs(query, viewer?.id);
  }

  @UseGuards(OptionalJwtGuard)
  @Get('gallery/:id')
  async publicJob(@Param('id') id: string, @Req() req: Request) {
    const viewer = req.user as { id: string } | undefined;
    return this.jobService.getPublicJobById(id, viewer?.id);
  }

  @UseGuards(JwtGuard)
  @Post('gallery/:id/like')
  async like(@Param('id') id: string, @GetUser() user: { id: string }) {
    return this.jobService.likePublicJob(id, user.id);
  }

  @UseGuards(JwtGuard)
  @Delete('gallery/:id/like')
  async unlike(@Param('id') id: string, @GetUser() user: { id: string }) {
    return this.jobService.unlikePublicJob(id, user.id);
  }

  @UseGuards(JwtGuard)
  @Patch(':id/share')
  async updateSharing(
    @Param('id') id: string,
    @GetUser() user: any,
    @Body() dto: UpdateJobShareDto,
  ) {
    return this.jobService.updateJobSharing(id, user.id, dto);
  }

  @UseGuards(JwtGuard)
  @Get('list-published')
  async listJobsofMyPublishedVideo(
    @GetUser() user: { id: string },
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListPublishedJobsDto,
  ) {
    return this.jobService.listJobsofMyPublishedVideo(user.id, query.page, query.take);
  }

  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  async deleteFailedJob(
    @Param('id') id: string,
    @GetUser() user: { id: string },
  ) {
    await this.jobService.deleteFailedJob(id, user.id);
  }

  @UseGuards(JwtGuard)
  @Get(':id')
  async getJob(@Param('id') id: string, @GetUser() user: any) {
    return this.jobService.getJobByIdForUser(id, user.id);
  }

  @UseGuards(JwtGuard)
  @Get()
  async myJobs(@GetUser() user: any) {
    return this.jobService.listJobsForUser(user.id, 50);
  }
}
