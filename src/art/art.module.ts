import { Module } from '@nestjs/common';
import { ArtController } from './art.controller';
import { ArtService } from './art.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { CloudinaryModule } from 'src/cloudinary/cloudinary.module';
import { AnimationController } from 'src/animation/animation.controller';

@Module({
  imports: [PrismaModule, CloudinaryModule],
  controllers: [ArtController, AnimationController],
  providers: [ArtService]
})
export class ArtModule {}
