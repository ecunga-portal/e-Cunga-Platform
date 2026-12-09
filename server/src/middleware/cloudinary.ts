import type { NextFunction, Request, Response } from 'express';
import { configureCloudinary, isCloudinaryConfigured } from '../config/cloudinary.js';

/** Rejects upload routes with 503 when Cloudinary credentials are missing. */
export function requireCloudinary(_req: Request, res: Response, next: NextFunction) {
  if (!isCloudinaryConfigured()) {
    return res.status(503).json({
      error: 'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
    });
  }
  configureCloudinary();
  next();
}
