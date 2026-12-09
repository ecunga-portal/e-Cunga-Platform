import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as notificationsController from '../controllers/notifications.controller.js';

/** /api/notifications — in-app notifications for the signed-in user. */
const router = Router();

router.use(requireAuth);

router.get('/', notificationsController.listNotifications);
router.patch('/:id/read', notificationsController.markNotificationRead);
router.delete('/:id', notificationsController.deleteNotification);

export default router;
