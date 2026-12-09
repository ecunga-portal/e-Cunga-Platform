import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { MEDIA_UPLOAD_MAX_BYTES } from '../config/cloudinary.js';
import { errorMessage } from '../utils/errors.js';

/**
 * File-upload middleware (multer, in-memory). Every uploader used by the API lives here
 * so size limits and allowed file types can be reviewed in one place.
 */

const REGISTRATION_LOGO_MAX_BYTES = 5 * 1024 * 1024;
const CAMPAIGN_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
const PARTNER_LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** POST /api/auth/register — company / supplier logo (any type, 5 MB). */
export const registrationLogoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: REGISTRATION_LOGO_MAX_BYTES },
});

/** POST /api/media/upload — chat media: images, video, PDF. */
export const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MEDIA_UPLOAD_MAX_BYTES },
  fileFilter(_req, file, cb) {
    const m = file.mimetype || '';
    if (/^image\/|^video\/|^application\/pdf/.test(m)) {
      cb(null, true);
      return;
    }
    cb(new Error('Only images, video, or PDF are allowed.'));
  },
});

/** POST /api/admin/news-campaigns/upload — newsletter attachments: images or PDF. */
export const campaignUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CAMPAIGN_UPLOAD_MAX_BYTES },
  fileFilter(_req, file, cb) {
    const m = file.mimetype || '';
    if (/^image\/|^application\/pdf/.test(m)) {
      cb(null, true);
      return;
    }
    cb(new Error('Only images or PDF files are allowed.'));
  },
});

/** POST /api/admin/trusted-partners/upload — homepage partner logos: images only. */
export const partnerLogoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PARTNER_LOGO_MAX_BYTES },
  fileFilter(_req, file, cb) {
    if (file.mimetype?.startsWith('image/')) {
      cb(null, true);
      return;
    }
    cb(new Error('Only image files are allowed.'));
  },
});

/** POST /api/admin/contact-inquiries/:id/reply — reply attachments (up to 5). */
export const contactReplyUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MEDIA_UPLOAD_MAX_BYTES, files: 5 },
  fileFilter(_req, file, cb) {
    const m = file.mimetype || '';
    if (/^image\/|^video\/|^application\/pdf|^application\/msword|^application\/vnd\.|^text\//.test(m)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: images, video, PDF, Word, text.'));
    }
  },
});

/** Runs a multer handler and turns upload errors into a 400 JSON response. */
export function handleUpload(multerHandler: RequestHandler, fallbackMessage = 'Upload failed.') {
  return function uploadMiddleware(req: Request, res: Response, next: NextFunction) {
    multerHandler(req, res, (err?: unknown) => {
      if (err) {
        return res.status(400).json({ error: errorMessage(err, fallbackMessage) });
      }
      next();
    });
  };
}

/** Like handleUpload, but only for multipart requests; JSON bodies pass straight through. */
export function handleOptionalMultipartUpload(multerHandler: RequestHandler, fallbackMessage = 'Upload error.') {
  const upload = handleUpload(multerHandler, fallbackMessage);
  return function optionalMultipartUpload(req: Request, res: Response, next: NextFunction) {
    const ct = req.headers['content-type'] || '';
    if (ct.includes('multipart/form-data')) {
      return upload(req, res, next);
    }
    // JSON body — already parsed by express.json()
    next();
  };
}
