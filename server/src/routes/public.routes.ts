import express from 'express';
import { cacheMiddleware } from '../middleware/cache.js';
import * as publicController from '../controllers/public.controller.js';

/** /api/public — unauthenticated marketing-site data (cached). */
const router = express.Router();

router.get('/home-stats', cacheMiddleware(300), publicController.getHomeStats);
router.get('/trusted-partners', cacheMiddleware(300), publicController.listTrustedPartners);

export default router;
