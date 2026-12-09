import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireCloudinary } from '../middleware/cloudinary.js';
import { handleUpload, mediaUpload } from '../middleware/upload.js';
import * as mediaController from '../controllers/media.controller.js';

/** /api/media — chat media uploads (Cloudinary). */
const router = Router();

router.use(requireAuth);

router.post('/upload', requireCloudinary, handleUpload(mediaUpload.single('file')), mediaController.uploadMedia);
router.get('/library', mediaController.listMediaLibrary);

export default router;
