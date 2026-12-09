import { v2 as cloudinary, type UploadApiOptions, type UploadApiResponse } from 'cloudinary';

/** Default max upload size (10MB) — override via MEDIA_UPLOAD_MAX_BYTES. */
export const MEDIA_UPLOAD_MAX_BYTES = Number(
  process.env.MEDIA_UPLOAD_MAX_BYTES || 10 * 1024 * 1024
);

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

export function configureCloudinary() {
  if (!isCloudinaryConfigured()) return;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
    api_key: process.env.CLOUDINARY_API_KEY?.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET?.trim(),
    secure: true,
  });
}

type CloudinaryResourceType = NonNullable<UploadApiOptions['resource_type']>;

interface CloudinaryUploadOptions extends Omit<UploadApiOptions, 'resource_type'> {
  resourceType?: CloudinaryResourceType;
  resource_type?: CloudinaryResourceType;
}

export function uploadBufferToCloudinary(buffer: Buffer, opts: CloudinaryUploadOptions = {}) {
  return new Promise<UploadApiResponse | undefined>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { ...opts, resource_type: opts.resourceType || opts.resource_type || 'auto' },
      (err, result) => {
        if (err) reject(err);
        else resolve(result);
      }
    );
    stream.end(buffer);
  });
}
