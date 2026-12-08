import { Router } from 'express';
import { requireAuth, requireRoles, requirePermission } from '../middleware/auth.js';
import * as supplierDirectoryController from '../controllers/supplierDirectory.controller.js';

/** /api/supplier-directory — marketplace suppliers a buyer can connect to. */
const router = Router();

router.use(requireAuth);

router.get('/', requireRoles('supervisor', 'admin', 'accountant'), requirePermission('suppliers:all'), supplierDirectoryController.listSuppliers);
router.get('/:supplierId', requireRoles('supervisor', 'admin', 'accountant'), requirePermission('suppliers:all'), supplierDirectoryController.getSupplier);
router.post('/:supplierId/connect', requireRoles('supervisor', 'admin'), requirePermission('suppliers:all'), supplierDirectoryController.connectSupplier);

export default router;
