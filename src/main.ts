import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { BullBoardModule } from './queue/bull/bullboard.module';
import * as express from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });
  const port = Number(process.env.PORT ?? 3333);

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


// hello world

  const bullBoard = app.get(BullBoardModule);
  app.use(bullBoard.router);

  await app.listen(port, '0.0.0.0');
  console.log(`Server running on http://0.0.0.0:${port}`);
}

bootstrap();
