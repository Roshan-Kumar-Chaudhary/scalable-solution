import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { BullBoardModule } from './queue/bull/bullboard.module';
import * as express from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({
    whitelist:true,
  }));

    // ✅ Raw body ONLY for webhook route
  app.use('/billing/webhook', express.raw({ type: 'application/json' }));

    // Mount bull-board router
  const bullBoard = app.get(BullBoardModule);
  app.use(bullBoard.router);

  await app.listen(process.env.PORT ?? 3333);
}
bootstrap();
