import axios from 'axios';

type CreateTaskResponse = {
  id: string;
};

type QueryTaskResponse = {
  id: string;
  status?: string;
  state?: string;
  data?: {
    status?: string;
    state?: string;
    content?: {
      video_url?: string;
    };
    video_url?: string;
  };
  content?: {
    video_url?: string;
    video_url_list?: string[];
  };
  video_url?: string;
  output_url?: string;
  error?: unknown;
};

export type SeedanceTaskSnapshot = {
  taskId: string;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  providerStatus: string | null;
  videoUrl: string | null;
  error: unknown;
};

const DEFAULT_SEEDANCE_API_URL =
  'https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks';
const SEEDANCE_API_URL =
  process.env.SEEDANCE_API_URL ||
  process.env.ARK_SEEDANCE_API_URL ||
  DEFAULT_SEEDANCE_API_URL;
const SEEDANCE_API_KEY = process.env.SEEDANCE_API_KEY || process.env.ARK_API_KEY;
const DEFAULT_SEEDANCE_MODEL =
  process.env.SEEDANCE_MODEL || 'seedance-1-0-pro-fast-251015';

if (!SEEDANCE_API_KEY) {
  throw new Error('SEEDANCE_API_KEY or ARK_API_KEY is missing');
}

export class SeedanceApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'SeedanceApiError';
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildQueryTaskUrl(taskId: string) {
  return `${SEEDANCE_API_URL}/${taskId}`;
}

function normalizeStatus(data: QueryTaskResponse): string {
  return (data.status || data.state || data.data?.status || data.data?.state || '').toUpperCase();
}

function extractVideoUrl(data: QueryTaskResponse): string | null {
  return (
    data.content?.video_url ||
    data.content?.video_url_list?.[0] ||
    data.video_url ||
    data.output_url ||
    data.data?.content?.video_url ||
    data.data?.video_url ||
    null
  );
}

function buildPromptText(params: {
  prompt: string;
  durationMs: number;
  resolution: '480p' | '720p' | '1080p';
  aspectRatio: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';
}) {
  const durationSeconds = Math.max(
    2,
    Math.min(12, Math.round(params.durationMs / 1000)),
  );

  const trimmedPrompt = params.prompt.trim();
  return `${trimmedPrompt} --resolution ${params.resolution} --ratio ${params.aspectRatio} --duration ${durationSeconds} --camerafixed false`;
}

function resolvePrompt(prompt?: string) {
  return (
    prompt ||
    process.env.SEEDANCE_PROMPT ||
    'Create a 5-second animation of a given art. The art should have smooth movements and the background should be vibrant and lively.'
  );
}

export async function createSeedanceTask(params: {
  model: string;
  imageUrl: string;
  durationMs: number;
  prompt?: string;
  resolution: '480p' | '720p' | '1080p';
  aspectRatio: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';
  quantity: 1;
  referenceImageUrl?: string;
}) {
  const content = [
    {
      type: 'text',
      text: buildPromptText({
        prompt: resolvePrompt(params.prompt),
        durationMs: params.durationMs,
        resolution: params.resolution,
        aspectRatio: params.aspectRatio,
      }),
    },
    {
      type: 'image_url',
      image_url: {
        url: params.imageUrl,
      },
    },
  ];

  if (params.referenceImageUrl) {
    content.push({
      type: 'image_url',
      image_url: {
        url: params.referenceImageUrl,
      },
    });
  }

  const payload = {
    model: params.model,
    content,
  };

  let res: Awaited<ReturnType<typeof axios.post<CreateTaskResponse>>>;

  try {
    res = await axios.post<CreateTaskResponse>(SEEDANCE_API_URL!, payload, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${SEEDANCE_API_KEY}`,
      },
      timeout: 120000,
    });
  } catch (error) {
    throw toSeedanceApiError(error);
  }

  if (!res.data?.id) {
    throw new Error(
      `Seedance create task did not return id. Got: ${JSON.stringify(res.data)}`,
    );
  }

  return res.data.id;
}

export async function getSeedanceTaskStatus(
  taskId: string,
): Promise<SeedanceTaskSnapshot> {
  let res: Awaited<ReturnType<typeof axios.get<QueryTaskResponse>>>;

  try {
    res = await axios.get<QueryTaskResponse>(buildQueryTaskUrl(taskId), {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${SEEDANCE_API_KEY}`,
      },
      timeout: 120000,
    });
  } catch (error) {
    throw toSeedanceApiError(error);
  }

  const data = res.data;
  const status = normalizeStatus(data);
  const videoUrl = extractVideoUrl(data);

  if (
    status === 'FAILED' ||
    status === 'ERROR' ||
    status === 'EXPIRED' ||
    status === 'CANCELLED'
  ) {
    return {
      taskId,
      status: 'FAILED',
      providerStatus: status || null,
      videoUrl: null,
      error: data.error ?? data,
    };
  }

  if (
    status === 'SUCCEEDED' ||
    status === 'SUCCESS' ||
    (videoUrl && !['FAILED', 'ERROR', 'EXPIRED', 'CANCELLED'].includes(status))
  ) {
    return {
      taskId,
      status: 'COMPLETED',
      providerStatus: status || null,
      videoUrl,
      error: null,
    };
  }

  return {
    taskId,
    status: 'PROCESSING',
    providerStatus: status || null,
    videoUrl: null,
    error: null,
  };
}

async function waitForSeedanceVideo(taskId: string) {
  const maxAttempts = 60;
  const pollIntervalMs = 10000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const snapshot = await getSeedanceTaskStatus(taskId);

    if (snapshot.status === 'COMPLETED') {
      if (!snapshot.videoUrl) {
        throw new Error(
          `Seedance task succeeded but no video_url found. taskId=${taskId}`,
        );
      }

      return snapshot.videoUrl;
    }

    if (snapshot.status === 'FAILED') {
      throw new Error(
        `Seedance task failed. taskId=${taskId}, response=${JSON.stringify(snapshot.error)}`,
      );
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(`Seedance task timed out after polling. taskId=${taskId}`);
}

export async function callSeedance(params: {
  imageUrl: string;
  durationMs: number;
  prompt?: string;
  model?: string;
  resolution?: '480p' | '720p' | '1080p';
  aspectRatio?: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';
  quantity?: number;
  audioEnabled?: boolean;
  referenceImageUrl?: string;
}) {
  const taskId = await createSeedanceTask({
    model: params.model || DEFAULT_SEEDANCE_MODEL,
    imageUrl: params.imageUrl,
    durationMs: params.durationMs,
    prompt: params.prompt,
    resolution: params.resolution || '480p',
    aspectRatio: params.aspectRatio || '16:9',
    quantity: 1,
    referenceImageUrl: params.referenceImageUrl,
  });

  const videoUrl = await waitForSeedanceVideo(taskId);

  return { taskId, videoUrl };
}

function toSeedanceApiError(error: unknown): SeedanceApiError {
  if (!isAxiosLikeError(error)) {
    return new SeedanceApiError('Seedance request failed');
  }

  const statusCode = error.response?.status;
  const errorBody = error.response?.data?.error;
  const code = typeof errorBody?.code === 'string' ? errorBody.code : undefined;
  const providerMessage =
    typeof errorBody?.message === 'string' ? errorBody.message : undefined;

  return new SeedanceApiError(
    providerMessage || error.message || 'Seedance request failed',
    statusCode,
    code,
  );
}

function isAxiosLikeError(error: unknown): error is {
  message?: string;
  response?: {
    status?: number;
    data?: {
      error?: {
        code?: unknown;
        message?: unknown;
      };
    };
  };
} {
  return typeof error === 'object' && error !== null && 'response' in error;
}
