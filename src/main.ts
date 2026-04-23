import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { BullBoardModule } from './queue/bull/bullboard.module';
import * as express from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
    }),
  );

  app.enableCors({
    origin: true,
    credentials: true,
  });

  // Keep the raw body available for Stripe signature verification
  app.use(
    '/billing/webhook',
    express.raw({ type: 'application/json' }),
  );

  const bullBoard = app.get(BullBoardModule);
  app.use(bullBoard.router);

  await app.listen(process.env.PORT ?? 3333);
  console.log(`Server running on http://localhost:${process.env.PORT ?? 3333}`);
}

bootstrap();