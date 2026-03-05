
// import { Controller, Post, Body, Res, HttpStatus } from '@nestjs/common';
// import { HuggingfaceService } from './huggingface.service';
// import { Response } from 'express';

// @Controller('ai/images')
// export class HuggingfaceController {
//   constructor(private readonly huggingfaceService: HuggingfaceService) {}

//   @Post('generate')
//   async generateImage(
//     @Body() body: { prompt: string },
//     @Res() res: Response,
//   ) {
//     try {
//       const { prompt } = body;
      
//       if (!prompt || typeof prompt !== 'string') {
//         return res.status(HttpStatus.BAD_REQUEST).json({
//           error: 'Prompt is required and must be a string',
//         });
//       }

//       const imageBuffer = await this.huggingfaceService.generateImage(prompt);
      
//       res.set('Content-Type', 'image/png');
//       res.send(imageBuffer);
//     } catch (error) {
//       return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
//         error: error.message || 'Failed to generate image',
//       });
//     }
//   }
// }