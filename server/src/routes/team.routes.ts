import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import * as teamController from '../controllers/team.controller.js';

/** /api/team — team lookups (e.g. supplier users). */
const router = Router();

router.use(requireAuth);

router.get('/suppliers', requireRoles('accountant', 'admin', 'supervisor'), teamController.listSupplierUsers);

export default router;
