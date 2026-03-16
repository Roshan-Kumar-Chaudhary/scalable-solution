
// // src/queue/animation.worker.ts
// import 'dotenv/config';
// import { Worker, Job } from 'bullmq';
// import { PrismaClient } from '@prisma/client';
// import axios from 'axios';
// import { redisConfig } from '../redis/redis.connection';
// import { CloudinaryService } from '../cloudinary/cloudinary.service';

// const prisma = new PrismaClient();
// const cloudinary = new CloudinaryService();

// // The queue name MUST match animationQueue's name
// const QUEUE_NAME = 'seedance-animation';
// const REDIS_PREFIX = 'seedance_app';

// type SeedanceResponse = {
//   video_url: string;
//   // If Seedance returns something else (task_id etc), log it and adjust.
// };

// async function callSeedance(params: { imageUrl: string; durationMs: number; preset: string }) {
//   if (!process.env.SEEDANCE_API_URL) throw new Error('SEEDANCE_API_URL is missing');
//   if (!process.env.SEEDANCE_API_KEY) throw new Error('SEEDANCE_API_KEY is missing');

//   const res = await axios.post<SeedanceResponse>(
//     process.env.SEEDANCE_API_URL,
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

//   // If you don't know what Seedance returns yet, uncomment once:
//   // console.log('Seedance response:', res.data);

//   if (!res.data?.video_url) {
//     throw new Error(`Seedance did not return video_url. Got: ${JSON.stringify(res.data)}`);
//   }

//   return res.data.video_url;
// }

// // Worker processor
// async function processor(bullJob: Job) {
//   const { jobId } = bullJob.data as { jobId: string };
//   if (!jobId) throw new Error('Missing jobId in BullMQ job data');

//   console.log(`[worker] picked jobId=${jobId}`);

//   // 1) load Job + drawing url
//   const dbJob = await prisma.job.findUnique({
//     where: { id: jobId },
//     include: { drawingFile: true },
//   });

//   if (!dbJob) throw new Error('Job not found');
//   if (!dbJob.drawingFile?.url) throw new Error('Drawing URL missing');

//   // 2) set processing
//   await prisma.job.update({
//     where: { id: jobId },
//     data: { status: 'PROCESSING', startedAt: new Date() },
//   });

//   try {
//     // 3) call Seedance
//     console.log(`[worker] calling seedance for jobId=${jobId}`);
//     const seedanceVideoUrl = await callSeedance({
//       imageUrl: dbJob.drawingFile.url,
//       durationMs: dbJob.durationMs ?? 6000,
//       preset: dbJob.motionPreset ?? 'default_5s',
//     });

//     console.log(`[worker] seedance returned url for jobId=${jobId}: ${seedanceVideoUrl}`);

//     // 4) Download result video (buffer) and upload to Cloudinary so you control storage
//     const videoArrayBuffer = (
//       await axios.get(seedanceVideoUrl, { responseType: 'arraybuffer', timeout: 120000 })
//     ).data as ArrayBuffer;

//     const uploadedVideo = await cloudinary.uploadBuffer({
//       buffer: Buffer.from(videoArrayBuffer),
//       folder: 'outputs',
//       resource_type: 'video',
//     });

//     console.log(`[worker] uploaded output to cloudinary for jobId=${jobId}: ${uploadedVideo.secureUrl}`);

//     // 5) create OUTPUT FileObject
//     const output = await prisma.fileObject.create({
//       data: {
//         userId: dbJob.userId,
//         kind: 'OUTPUT',
//         status: 'READY',
//         bucket: 'cloudinary',
//         key: uploadedVideo.publicId,
//         url: uploadedVideo.secureUrl,
//         mimeType: 'video/mp4',
//         sizeBytes: BigInt(uploadedVideo.bytes),
//         durationMs: dbJob.durationMs ?? 6000,
//       },
//     });

//     // 6) update Job completed
//     await prisma.job.update({
//       where: { id: jobId },
//       data: {
//         status: 'COMPLETED',
//         outputFileId: output.id,
//         finishedAt: new Date(),
//       },
//     });

//     console.log(`[worker] completed jobId=${jobId}`);

//     return { outputUrl: uploadedVideo.secureUrl };
//   } catch (e: any) {
//     console.error(`[worker] failed jobId=${jobId}`, e?.message || e);

//     await prisma.job.update({
//       where: { id: jobId },
//       data: {
//         status: 'FAILED',
//         errorMessage: e?.message ?? 'Seedance failed',
//         finishedAt: new Date(),
//       },
//     });

//     throw e;
//   }
// }

// // Create Worker (must match queue name + prefix)
// export const animationWorker = new Worker(QUEUE_NAME, processor, {
//   connection: redisConfig,
//   prefix: REDIS_PREFIX,
// });

// // Optional event logs
// animationWorker.on('completed', (job) => {
//   console.log(`[worker] bullmq completed id=${job.id}`);
// });

// animationWorker.on('failed', (job, err) => {
//   console.log(`[worker] bullmq failed id=${job?.id} err=${err?.message}`);
// });

import 'dotenv/config';
import { Worker, Job } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import axios from 'axios';
import { redisConfig } from '../redis/redis.connection';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

const prisma = new PrismaClient();
const cloudinary = new CloudinaryService();

const QUEUE_NAME = 'seedance-animation';
const REDIS_PREFIX = 'seedance_app';

const SEEDANCE_API_URL = process.env.SEEDANCE_API_URL;
const SEEDANCE_API_KEY = process.env.SEEDANCE_API_KEY;
const SEEDANCE_MODEL =
  process.env.SEEDANCE_MODEL || 'seedance-1-0-pro-fast-251015';

if (!SEEDANCE_API_URL) {
  throw new Error('SEEDANCE_API_URL is missing');
}
if (!SEEDANCE_API_KEY) {
  throw new Error('SEEDANCE_API_KEY is missing');
}

type CreateTaskResponse = {
  id: string;
};

type QueryTaskResponse = {
  id: string;
  status?: string;
  state?: string;
  content?: {
    video_url?: string;
  };
  video_url?: string;
  error?: unknown;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildQueryTaskUrl(taskId: string) {
  return `${SEEDANCE_API_URL}/${taskId}`;
}

function normalizeStatus(data: QueryTaskResponse): string {
  return (data.status || data.state || '').toUpperCase();
}

function extractVideoUrl(data: QueryTaskResponse): string | null {
  return data.content?.video_url || data.video_url || null;
}

async function createSeedanceTask(params: {
  imageUrl: string;
  durationMs: number;
  prompt: string;
}) {
  const durationSeconds = Math.max(
    4,
    Math.min(12, Math.round(params.durationMs / 1000)),
  );

  const payload = {
    model: SEEDANCE_MODEL,
    content: [
      {
        type: 'text',
        text: params.prompt,
      },
      {
        type: 'image_url',
        image_url: {
          url: params.imageUrl,
        },
      },
    ],
    duration: durationSeconds,
    resolution: '480p',
    ratio: '16:9',
    watermark: true,
  };

  console.log('[worker] create task payload:', JSON.stringify(payload, null, 2));

  const res = await axios.post<CreateTaskResponse>(SEEDANCE_API_URL!, payload, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${SEEDANCE_API_KEY}`,
    },
    timeout: 120000,
  });

  if (!res.data?.id) {
    throw new Error(
      `Seedance create task did not return id. Got: ${JSON.stringify(res.data)}`,
    );
  }

  return res.data.id;
}

async function waitForSeedanceVideo(taskId: string) {
  const maxAttempts = 60; // ~10 minutes if polling every 10s
  const pollIntervalMs = 10000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const queryUrl = buildQueryTaskUrl(taskId);

    const res = await axios.get<QueryTaskResponse>(queryUrl, {
      headers: {
        Authorization: `Bearer ${SEEDANCE_API_KEY}`,
      },
      timeout: 120000,
    });

    const data = res.data;
    const status = normalizeStatus(data);
    const videoUrl = extractVideoUrl(data);

    console.log(
      `[worker] poll taskId=${taskId} attempt=${attempt} status=${status} videoUrl=${videoUrl ?? 'null'}`,
    );

    if (
      status === 'SUCCEEDED' ||
      status === 'SUCCESS' ||
      (videoUrl && !['FAILED', 'ERROR', 'EXPIRED'].includes(status))
    ) {
      if (!videoUrl) {
        throw new Error(
          `Seedance task succeeded but no video_url found. Got: ${JSON.stringify(data)}`,
        );
      }
      return videoUrl;
    }

    if (
      status === 'FAILED' ||
      status === 'ERROR' ||
      status === 'EXPIRED' ||
      status === 'CANCELLED'
    ) {
      throw new Error(
        `Seedance task failed. taskId=${taskId}, response=${JSON.stringify(data)}`,
      );
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(`Seedance task timed out after polling. taskId=${taskId}`);
}

async function callSeedance(params: {
  imageUrl: string;
  durationMs: number;
  preset: string;
}) {
  const prompt =
    process.env.SEEDANCE_PROMPT ||
    'Create a 5-second animation of a given art. The art should have smooth movements and the background should be vibrant and lively.';

  const taskId = await createSeedanceTask({
    imageUrl: params.imageUrl,
    durationMs: params.durationMs,
    prompt,
  });

  console.log(`[worker] seedance task created taskId=${taskId}`);

  const videoUrl = await waitForSeedanceVideo(taskId);

  return videoUrl;
}

async function processor(bullJob: Job) {
  const { jobId } = bullJob.data as { jobId: string };
  if (!jobId) throw new Error('Missing jobId in BullMQ job data');

  console.log(`[worker] picked jobId=${jobId}`);

  const dbJob = await prisma.job.findUnique({
    where: { id: jobId },
    include: { drawingFile: true },
  });

  if (!dbJob) throw new Error('Job not found');
  if (!dbJob.drawingFile?.url) throw new Error('Drawing URL missing');

  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: 'PROCESSING',
      startedAt: new Date(),
      errorMessage: null,
    },
  });

  try {
    console.log(`[worker] calling seedance for jobId=${jobId}`);

    const seedanceVideoUrl = await callSeedance({
      imageUrl: dbJob.drawingFile.url,
      durationMs: dbJob.durationMs ?? 6000,
      preset: dbJob.motionPreset ?? 'default_5s',
    });

    console.log(
      `[worker] seedance returned video url for jobId=${jobId}: ${seedanceVideoUrl}`,
    );

    const videoArrayBuffer = (
      await axios.get(seedanceVideoUrl, {
        responseType: 'arraybuffer',
        timeout: 120000,
      })
    ).data as ArrayBuffer;

    const uploadedVideo = await cloudinary.uploadBuffer({
      buffer: Buffer.from(videoArrayBuffer),
      folder: 'outputs',
      resource_type: 'video',
    });

    console.log(
      `[worker] uploaded output to cloudinary for jobId=${jobId}: ${uploadedVideo.secureUrl}`,
    );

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

    if (e?.response) {
      console.error('[worker] seedance error status:', e.response.status);
      console.error(
        '[worker] seedance error data:',
        JSON.stringify(e.response.data, null, 2),
      );
    }

    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: 'FAILED',
        errorMessage:
          e?.response?.data
            ? JSON.stringify(e.response.data)
            : e?.message ?? 'Seedance failed',
        finishedAt: new Date(),
      },
    });

    throw e;
  }
}

export const animationWorker = new Worker(QUEUE_NAME, processor, {
  connection: redisConfig,
  prefix: REDIS_PREFIX,
});

animationWorker.on('completed', (job) => {
  console.log(`[worker] bullmq completed id=${job.id}`);
});

animationWorker.on('failed', (job, err) => {
  console.log(`[worker] bullmq failed id=${job?.id} err=${err?.message}`);
});