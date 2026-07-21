import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ArtController } from './art.controller';
import { ArtService } from './art.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { CloudinaryModule } from 'src/cloudinary/cloudinary.module';
import { AnimationController } from 'src/animation/animation.controller';

@Module({
  imports: [
    PrismaModule,
    CloudinaryModule,
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
    }),
  ],
  controllers: [ArtController, AnimationController],
  providers: [ArtService]
})
export class ArtModule {}
