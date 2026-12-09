import { Router } from 'express';
import { requireAuth, requireRoles, requirePermission } from '../middleware/auth.js';
import * as requisitionsController from '../controllers/requisitions.controller.js';

/** /api/requisitions — requisition lifecycle: draft → review → proforma → fulfilment. */
const router = Router();

router.use(requireAuth);

router.get('/', requisitionsController.listRequisitions);
router.post('/', requireRoles('clerk', 'admin'), requirePermission('requisitions:manual'), requisitionsController.createRequisition);
router.patch('/:id/review', requireRoles('supervisor', 'admin'), requisitionsController.reviewRequisition);
router.post('/:id/supplier-proforma', requireRoles('supplier', 'admin'), requisitionsController.submitSupplierProforma);
router.post('/:id/clerk-proforma-review', requireRoles('clerk', 'admin'), requisitionsController.reviewProformaAsClerk);
router.post('/:id/submit-draft', requireRoles('clerk', 'admin'), requisitionsController.submitDraft);
router.patch('/:id/draft', requireRoles('clerk', 'admin'), requisitionsController.updateDraft);
router.delete('/:id/draft', requireRoles('clerk', 'admin'), requisitionsController.deleteDraft);
router.patch('/:id/clerk-upload-external', requireRoles('clerk', 'admin'), requisitionsController.uploadExternalDocument);

export default router;
