import { Router } from 'express';
import * as newsletterController from '../controllers/newsletter.controller.js';

/** /api/newsletter — public newsletter subscribe / unsubscribe. */
const router = Router();

router.post('/subscribe', newsletterController.subscribe);
router.post('/unsubscribe', newsletterController.unsubscribe);

export default router;
