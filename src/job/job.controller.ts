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
import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtGuard } from 'src/auth/guard/jwt.guard';
import { GetUser } from 'src/auth/decorator';
import { JobService } from './job.service';

@Controller('jobs')
@UseGuards(JwtGuard)
export class JobsController {
  constructor(private readonly jobService: JobService) {}

  @Get(':id')
  async getJob(@Param('id') id: string, @GetUser() user: any) {
    return this.jobService.getJobByIdForUser(id, user.id);
  }

  @Get()
  async myJobs(@GetUser() user: any) {
    return this.jobService.listJobsForUser(user.id, 50);
  }
}