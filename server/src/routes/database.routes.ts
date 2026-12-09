import { Router } from 'express';
import { requireSetupOrAdmin } from '../middleware/auth.js';
import * as databaseController from '../controllers/database.controller.js';

/** /api/database — collection/index maintenance (setup key or admin). */
const router = Router();

router.post('/sync', requireSetupOrAdmin, databaseController.syncCollections);
router.get('/status', requireSetupOrAdmin, databaseController.getStatus);

export default router;
