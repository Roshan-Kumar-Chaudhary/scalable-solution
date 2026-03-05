// art-upload.interceptors.ts
import { FileInterceptor } from '@nestjs/platform-express';
import * as multer from 'multer';

export const ArtUploadInterceptor = () =>
  FileInterceptor('media', {
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    fileFilter: (_req, file, cb) => {
      if (!file.mimetype.startsWith('image/')) {
        return cb(new Error('Only image uploads are allowed'), false);
      }
      cb(null, true);
    },
  });