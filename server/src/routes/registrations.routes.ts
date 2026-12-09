import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requirePlatformRegistrationAdmin } from '../middleware/platformAdmin.js';
import * as registrationsController from '../controllers/registrations.controller.js';

/** /api/registrations — platform review of new company registrations. */
const router = Router();

router.use(requireAuth);

router.get('/pending-companies', requirePlatformRegistrationAdmin, registrationsController.listPendingCompanies);
router.get('/companies', requirePlatformRegistrationAdmin, registrationsController.listCompanies);
router.post('/approve-company', requirePlatformRegistrationAdmin, registrationsController.approveCompany);
router.post('/reject-company', requirePlatformRegistrationAdmin, registrationsController.rejectCompany);
router.patch('/update-company', requirePlatformRegistrationAdmin, registrationsController.updateCompany);

export default router;
