
//  deepseek
// import { Injectable, Logger } from '@nestjs/common';
// import axios, { AxiosError } from 'axios';
// import { ConfigService } from '@nestjs/config';

// @Injectable()
// export class HuggingfaceService {
//   private readonly logger = new Logger(HuggingfaceService.name);
//   private readonly apiKey: string;
//   private readonly apiUrl: string;

//   constructor(private readonly configService: ConfigService) {
//     const apiKey = this.configService.get<string>('HUGGINGFACE_API_KEY');
//     if (!apiKey) {
//       throw new Error('HUGGINGFACE_API_KEY is not configured');
//     }
//     this.apiKey = apiKey;
//     this.apiUrl = 'https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-xl-base-1.0';
//   }
//   async generateImage(prompt: string): Promise<Buffer> {
//     try {
//       this.logger.log(`Generating image for prompt: ${prompt}`);
      
//       const response = await axios.post<ArrayBuffer>(
//         this.apiUrl,
//         { inputs: prompt },
//         {
//           headers: {
//             Authorization: `Bearer ${this.apiKey}`,
//             'Content-Type': 'application/json',
//           },
//           responseType: 'arraybuffer',
//           timeout: 30000,
//         },
//       );

//       this.logger.log('Image generated successfully');
//       return Buffer.from(response.data);
//     } catch (error) {
//       this.logger.error('Failed to generate image', error instanceof Error ? error.stack : String(error));
      
//       if (error instanceof AxiosError) {
//         if (error.response) {
//           throw new Error(
//             `Hugging Face API error: ${error.response.status} - ${JSON.stringify(error.response.data)}`
//           );
//         } else if (error.request) {
//           throw new Error('No response received from Hugging Face API');
//         }
//       }
      
//       throw new Error('Failed to generate image');
//     }
//   }
// }