import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as chatController from '../controllers/chat.controller.js';

/** /api/chat — one-to-one direct messaging threads. */
const router = Router();

router.use(requireAuth);

router.get('/threads', chatController.listThreads);
router.post('/threads/open', chatController.openThread);
router.get('/threads/:threadId/messages', chatController.listThreadMessages);
router.post('/threads/:threadId/messages', chatController.sendThreadMessage);
router.patch('/messages/:messageId', chatController.editMessage);
router.post('/messages/:messageId/reactions', chatController.toggleReaction);

export default router;
