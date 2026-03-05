// src/queue/bull-board/bullboard.module.ts
import { Module, OnModuleInit } from '@nestjs/common';
import { Router } from 'express';
import { ExpressAdapter } from '@bull-board/express';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';

import { animationQueue } from '../animation.queue';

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

    this.router.use('/admin/queues', serverAdapter.getRouter());
  }
}