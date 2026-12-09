import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import * as insightsController from '../controllers/insights.controller.js';

/** /api/insights — AI workspace insights and assistant chat. */
const router = Router();

router.get('/workspace', requireAuth, requireRoles('clerk', 'supervisor', 'accountant', 'admin', 'supplier'), insightsController.getWorkspaceInsight);
router.post('/chat', requireAuth, requireRoles('clerk', 'supervisor', 'accountant', 'admin', 'supplier'), insightsController.chatWithInsights);

export default router;
