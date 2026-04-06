// src/job/job.module.ts
import { Module } from '@nestjs/common';
import { JobsController } from './job.controller';
import { JobService } from './job.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { CloudinaryModule } from 'src/cloudinary/cloudinary.module';

@Module({
  imports: [PrismaModule, CloudinaryModule],
  controllers: [JobsController],
  providers: [JobService],
  exports: [JobService],
})
export class JobModule {}
