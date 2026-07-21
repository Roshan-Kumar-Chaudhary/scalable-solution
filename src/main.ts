import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { BullBoardModule } from './queue/bull/bullboard.module';
import * as express from 'express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  const port = Number(process.env.PORT ?? 3333);

  // Behind a reverse proxy/load balancer (Docker, DigitalOcean), so req.ip
  // reflects the real client IP instead of the proxy's — required for
  // IP-based rate limiting (ThrottlerGuard) to work per-client.
  app.set('trust proxy', 1);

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
