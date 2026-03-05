// import { Worker } from 'bullmq';
// import { redisConfig } from '../redis/redis.connection';
// import { PrismaClient } from '@prisma/client';
// import { CloudinaryService } from '../cloudinary/cloudinary.service';
// import axios from 'axios';

// const prisma = new PrismaClient();
// const cloudinary = new CloudinaryService();


// type SeedanceResponse = {
//   video_url: string; 
// };

// async function callSeedance(params: { imageUrl: string; durationMs: number; preset: string }) {
//   const res = await axios.post<SeedanceResponse>(
//     process.env.SEEDANCE_API_URL!,
//     {
//       image_url: params.imageUrl,
//       preset: params.preset,
//       duration_ms: params.durationMs,
//       prompt: process.env.SEEDANCE_PROMPT || 'animate this drawing with smooth motion',
//     },
//     {
//       headers: { Authorization: `Bearer ${process.env.SEEDANCE_API_KEY}` },
//       timeout: 120000,
//     },
//   );

//   return res.data.video_url;
// }

// export const animationWorker = new Worker(
//   'seedance_app',
//   async (job) => {
//     const { jobId } = job.data as { jobId: string };

//     // 1) load Job + drawing url
//     const dbJob = await prisma.job.findUnique({
//       where: { id: jobId },
//       include: { drawingFile: true },
//     });
//     if (!dbJob) throw new Error('Job not found');
//     if (!dbJob.drawingFile.url) throw new Error('Drawing URL missing');

//     // 2) set processing
//     await prisma.job.update({
//       where: { id: jobId },
//       data: { status: 'PROCESSING', startedAt: new Date() },
//     });

//     try {
//       // 3) call Seedance
//       const seedanceVideoUrl = await callSeedance({
//         imageUrl: dbJob.drawingFile.url!,
//         durationMs: dbJob.durationMs ?? 6000,
//         preset: dbJob.motionPreset ?? 'default_5s',
//       });

//       // 4) (optional but recommended) re-upload the result video to YOUR storage
//       // so it doesn't expire / so you control access
//       // Cloudinary: resource_type: 'video'
//       const videoBuffer = (await axios.get(seedanceVideoUrl, { responseType: 'arraybuffer' })).data as ArrayBuffer;
//       const uploadedVideo = await cloudinary.uploadBuffer({
//         buffer: Buffer.from(videoBuffer),
//         folder: 'outputs',
//         resource_type: 'video',
//       });

//       // 5) create OUTPUT FileObject
//       const output = await prisma.fileObject.create({
//         data: {
//           userId: dbJob.userId,
//           kind: 'OUTPUT',
//           status: 'READY',
//           bucket: 'cloudinary',
//           key: uploadedVideo.publicId,
//           url: uploadedVideo.secureUrl,
//           mimeType: 'video/mp4',
//           sizeBytes: BigInt(uploadedVideo.bytes),
//           durationMs: dbJob.durationMs ?? 6000,
//         },
//       });

//       // 6) update Job completed
//       await prisma.job.update({
//         where: { id: jobId },
//         data: {
//           status: 'COMPLETED',
//           outputFileId: output.id,
//           finishedAt: new Date(),
//         },
//       });

//       return { outputUrl: uploadedVideo.secureUrl };
//     } catch (e: any) {
//       await prisma.job.update({
//         where: { id: jobId },
//         data: {
//           status: 'FAILED',
//           errorMessage: e?.message ?? 'Seedance failed',
//           finishedAt: new Date(),
//         },
//       });
//       throw e;
//     }
//   },
//   { connection: redisConfig, prefix: 'seedance_app' },
// );

// src/queue/animation.worker.ts
import 'dotenv/config';
import { Worker, Job } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import axios from 'axios';
import { redisConfig } from '../redis/redis.connection';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

const prisma = new PrismaClient();
const cloudinary = new CloudinaryService();

// The queue name MUST match animationQueue's name
const QUEUE_NAME = 'seedance-animation';
const REDIS_PREFIX = 'seedance_app';

type SeedanceResponse = {
  video_url: string;
  // If Seedance returns something else (task_id etc), log it and adjust.
};

async function callSeedance(params: { imageUrl: string; durationMs: number; preset: string }) {
  if (!process.env.SEEDANCE_API_URL) throw new Error('SEEDANCE_API_URL is missing');
  if (!process.env.SEEDANCE_API_KEY) throw new Error('SEEDANCE_API_KEY is missing');

  const res = await axios.post<SeedanceResponse>(
    process.env.SEEDANCE_API_URL,
    {
      image_url: params.imageUrl,
      preset: params.preset,
      duration_ms: params.durationMs,
      prompt: process.env.SEEDANCE_PROMPT || 'animate this drawing with smooth motion',
    },
    {
      headers: { Authorization: `Bearer ${process.env.SEEDANCE_API_KEY}` },
      timeout: 120000,
    },
  );

  // If you don't know what Seedance returns yet, uncomment once:
  // console.log('Seedance response:', res.data);

  if (!res.data?.video_url) {
    throw new Error(`Seedance did not return video_url. Got: ${JSON.stringify(res.data)}`);
  }

  return res.data.video_url;
}

// Worker processor
async function processor(bullJob: Job) {
  const { jobId } = bullJob.data as { jobId: string };
  if (!jobId) throw new Error('Missing jobId in BullMQ job data');

  console.log(`[worker] picked jobId=${jobId}`);

  // 1) load Job + drawing url
  const dbJob = await prisma.job.findUnique({
    where: { id: jobId },
    include: { drawingFile: true },
  });

  if (!dbJob) throw new Error('Job not found');
  if (!dbJob.drawingFile?.url) throw new Error('Drawing URL missing');

  // 2) set processing
  await prisma.job.update({
    where: { id: jobId },
    data: { status: 'PROCESSING', startedAt: new Date() },
  });

  try {
    // 3) call Seedance
    console.log(`[worker] calling seedance for jobId=${jobId}`);
    const seedanceVideoUrl = await callSeedance({
      imageUrl: dbJob.drawingFile.url,
      durationMs: dbJob.durationMs ?? 6000,
      preset: dbJob.motionPreset ?? 'default_5s',
    });

    console.log(`[worker] seedance returned url for jobId=${jobId}: ${seedanceVideoUrl}`);

    // 4) Download result video (buffer) and upload to Cloudinary so you control storage
    const videoArrayBuffer = (
      await axios.get(seedanceVideoUrl, { responseType: 'arraybuffer', timeout: 120000 })
    ).data as ArrayBuffer;

    const uploadedVideo = await cloudinary.uploadBuffer({
      buffer: Buffer.from(videoArrayBuffer),
      folder: 'outputs',
      resource_type: 'video',
    });

    console.log(`[worker] uploaded output to cloudinary for jobId=${jobId}: ${uploadedVideo.secureUrl}`);

    // 5) create OUTPUT FileObject
    const output = await prisma.fileObject.create({
      data: {
        userId: dbJob.userId,
        kind: 'OUTPUT',
        status: 'READY',
        bucket: 'cloudinary',
        key: uploadedVideo.publicId,
        url: uploadedVideo.secureUrl,
        mimeType: 'video/mp4',
        sizeBytes: BigInt(uploadedVideo.bytes),
        durationMs: dbJob.durationMs ?? 6000,
      },
    });

    // 6) update Job completed
    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: 'COMPLETED',
        outputFileId: output.id,
        finishedAt: new Date(),
      },
    });

    console.log(`[worker] completed jobId=${jobId}`);

    return { outputUrl: uploadedVideo.secureUrl };
  } catch (e: any) {
    console.error(`[worker] failed jobId=${jobId}`, e?.message || e);

    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: 'FAILED',
        errorMessage: e?.message ?? 'Seedance failed',
        finishedAt: new Date(),
      },
    });

    throw e;
  }
}

// Create Worker (must match queue name + prefix)
export const animationWorker = new Worker(QUEUE_NAME, processor, {
  connection: redisConfig,
  prefix: REDIS_PREFIX,
});

// Optional event logs
animationWorker.on('completed', (job) => {
  console.log(`[worker] bullmq completed id=${job.id}`);
});

animationWorker.on('failed', (job, err) => {
  console.log(`[worker] bullmq failed id=${job?.id} err=${err?.message}`);
});