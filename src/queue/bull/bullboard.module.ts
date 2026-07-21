// src/queue/bull-board/bullboard.module.ts
import { Module, OnModuleInit } from '@nestjs/common';
import { Router, Request, Response, NextFunction } from 'express';
import { ExpressAdapter } from '@bull-board/express';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { createHash, timingSafeEqual } from 'crypto';

import { animationQueue } from '../animation.queue';

function safeCompare(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

function bullBoardBasicAuth(req: Request, res: Response, next: NextFunction) {
  const username = process.env.BULL_BOARD_USERNAME;
  const password = process.env.BULL_BOARD_PASSWORD;

  if (!username || !password) {
    res.status(503).send('Bull Board is not configured on this server');
    return;
  }

  const header = req.headers.authorization ?? '';
  const [scheme, encoded] = header.split(' ');

  if (scheme !== 'Basic' || !encoded) {
    res.set('WWW-Authenticate', 'Basic realm="Admin Queues"');
    res.status(401).send('Authentication required');
    return;
  }

  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const separatorIndex = decoded.indexOf(':');
  const providedUsername = separatorIndex === -1 ? decoded : decoded.slice(0, separatorIndex);
  const providedPassword = separatorIndex === -1 ? '' : decoded.slice(separatorIndex + 1);

  if (
    !safeCompare(providedUsername, username) ||
    !safeCompare(providedPassword, password)
  ) {
    res.set('WWW-Authenticate', 'Basic realm="Admin Queues"');
    res.status(401).send('Invalid credentials');
    return;
  }

  next();
}

@Module({})
export class BullBoardModule implements OnModuleInit {
  public router = Router();

  onModuleInit() {
    const serverAdapter = new ExpressAdapter();
    serverAdapter.setBasePath('/admin/queues');

    createBullBoard({
      queues: [
        new BullMQAdapter(animationQueue),
      ],
      serverAdapter,
    });

    this.router.use('/admin/queues', bullBoardBasicAuth, serverAdapter.getRouter());
  }
}