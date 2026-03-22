
// cloudinary.service.ts
import { Injectable } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';

@Injectable()
export class CloudinaryService {
  constructor() {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  async uploadBuffer(opts: {
    buffer: Buffer;
    folder: string;
    resource_type?: 'image' | 'video' | 'raw' | 'auto';
    public_id?: string;
  }): Promise<{ secureUrl: string; publicId: string; bytes: number; format?: string }> {
    const { buffer, folder, resource_type = 'auto', public_id } = opts;

    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder, resource_type, public_id },
        (error, result) => {
          if (error || !result) return reject(error);
          resolve({
            secureUrl: result.secure_url,
            publicId: result.public_id,
            bytes: result.bytes,
            format: result.format,
          });
        },
      );

      stream.end(buffer);
    });
  }

  async destroyAsset(
    publicId: string,
    resourceType: 'image' | 'video' | 'raw' = 'image',
  ): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      cloudinary.uploader.destroy(
        publicId,
        { resource_type: resourceType, invalidate: true },
        (error, result) => {
          if (error) return reject(error);
          if (result?.result === 'ok' || result?.result === 'not found') {
            return resolve();
          }

          reject(new Error(`Unexpected Cloudinary destroy result: ${result?.result}`));
        },
      );
    });
  }
}
