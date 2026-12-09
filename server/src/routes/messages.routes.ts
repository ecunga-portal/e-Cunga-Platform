import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as messagesController from '../controllers/messages.controller.js';

/** /api/messages — role-addressed portal inbox messages. */
const router = Router();

router.use(requireAuth);

router.get('/', messagesController.listMessages);
router.post('/', messagesController.sendMessage);
router.patch('/:id/read', messagesController.markMessageRead);
router.delete('/:id', messagesController.deleteMessage);

export default router;
