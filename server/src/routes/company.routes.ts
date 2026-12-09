import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import * as companyController from '../controllers/company.controller.js';

/** /api/company — settings of the signed-in user's company. */
const router = Router();

router.use(requireAuth);

router.get('/', companyController.getCompany);
router.patch('/', requireRoles('admin', 'supervisor'), companyController.updateCompany);

export default router;
