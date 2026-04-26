import 'dotenv/config';
import { Worker, Job } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import axios from 'axios';
import { redisConfig } from '../redis/redis.connection';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { callSeedance } from '../seedance/seedance.client';

const prisma = new PrismaClient();
const cloudinary = new CloudinaryService();

const QUEUE_NAME = 'seedance-animation';
const REDIS_PREFIX = 'seedance_app';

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
    const providerMeta =
      dbJob.providerMeta && typeof dbJob.providerMeta === 'object'
        ? (dbJob.providerMeta as {
            resolution?: '480p' | '720p' | '1080p';
            aspectRatio?: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';
            quantity?: number;
            audioEnabled?: boolean;
            referenceImageUrl?: string | null;
            model?: string;
          })
        : null;

    const { taskId, videoUrl: seedanceVideoUrl } = await callSeedance({
      imageUrl: dbJob.drawingFile.url,
      durationMs: dbJob.durationMs ?? 6000,
      prompt: dbJob.prompt ?? undefined,
      resolution: providerMeta?.resolution ?? '480p',
      aspectRatio: providerMeta?.aspectRatio ?? '16:9',
      quantity: 1,
      audioEnabled: providerMeta?.audioEnabled ?? false,
      referenceImageUrl: providerMeta?.referenceImageUrl ?? undefined,
      model: providerMeta?.model ?? undefined,
    });

    console.log(`[worker] seedance task created taskId=${taskId}`);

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
        errorMessage: e?.response?.data
          ? JSON.stringify(e.response.data)
          : (e?.message ?? 'Seedance failed'),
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
