import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import * as activityController from '../controllers/activity.controller.js';

/** /api/activity — workspace audit log (admins). */
const router = Router();

router.use(requireAuth, requireRoles('admin'));

router.get('/', activityController.listActivityLogs);

export default router;
