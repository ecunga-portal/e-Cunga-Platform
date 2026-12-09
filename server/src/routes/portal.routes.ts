import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as portalController from '../controllers/portal.controller.js';

/** /api/portal — aggregated portal state for the dashboard. */
const router = Router();

router.use(requireAuth);

router.get('/state', portalController.getPortalState);

export default router;
