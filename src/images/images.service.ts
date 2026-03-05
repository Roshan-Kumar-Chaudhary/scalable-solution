// import { Injectable } from '@nestjs/common';
// import { PrismaService } from '../prisma/prisma.service';
// // import { HuggingfaceService } from '../huggingface/huggingface.service';
// import { CloudinaryService } from '../cloudinary/cloudinary.service';

// @Injectable()
// export class ImagesService {
//   constructor(
//     private prisma: PrismaService,
//     // private huggingfaceService: HuggingfaceService,
//     private cloudinaryService: CloudinaryService,
//   ) {}

//   async createImage(userId: number, prompt: string) {
//     // 1. Generate image buffer from Hugging Face
//     // const imageBuffer = await this.huggingfaceService.generateImage(prompt);

//     // 2. Temporarily save buffer to disk (or use stream upload)
//     const tmp = require('tmp-promise');
//     const fs = require('fs/promises');

//     const tmpFile = await tmp.file({ postfix: '.png' });
//     // await fs.writeFile(tmpFile.path, imageBuffer);

//     // 3. Upload to Cloudinary
//     const imageUrl = await this.cloudinaryService.uploadImage(tmpFile.path);

//     // 4. Remove temp file
//     await tmpFile.cleanup();

//     // 5. Save to DB
//     const image = await this.prisma.image.create({
//       data: {
//         prompt,
//         imageUrl,
//         userId,
//       },
//     });

//     return image;
//   }

//   async findAllByUser(userId: number) {
//     return this.prisma.image.findMany({
//       where: { userId },
//       orderBy: { createdAt: 'desc' },
//     });
//   }
// }
