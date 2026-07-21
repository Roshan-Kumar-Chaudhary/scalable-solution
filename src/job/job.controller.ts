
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


  // delete failed job (only visible to the owner)
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  async deleteFailedJob(
    @Param('id') id: string,
    @GetUser() user: { id: string },
  ) {
    await this.jobService.deleteFailedJob(id, user.id);
  }


  //delete published job (only visible to the owner)
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete('published/:id')
  async deletePublishedJob(
    @Param('id') id: string,
    @GetUser() user: { id: string },
  ) {
    await this.jobService.deletePublishedJob(id, user.id);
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

  
  // get all the list of all publihed jobs for Admin dashboard with pagination and sorting
  @UseGuards(JwtGuard)
  @Get('admin/published')
  async listPublishedJobsForAdmin(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListPublishedJobsDto,
  ) {
    return this.jobService.listJobsofMyPublishedVideo('admin', query.page, query.take);
  } 

  
}
