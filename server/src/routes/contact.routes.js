import { Router } from 'express';
import * as contactController from '../controllers/contact.controller.js';

/** /api/contact — public "contact us" form. */
const router = Router();

router.post('/', contactController.submitContactInquiry);

export default router;
