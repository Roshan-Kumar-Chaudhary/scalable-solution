import { Queue } from 'bullmq';
import { redisConfig } from '../redis/redis.connection';

export const animationQueue = new Queue('seedance-animation', {
  connection: redisConfig,
  prefix: 'seedance_app',
});