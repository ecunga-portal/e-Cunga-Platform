import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import * as catalogController from '../controllers/catalog.controller.js';

/** /api/catalog — supplier catalog listings. */
const router = Router();

router.use(requireAuth);

router.get('/', catalogController.listCatalogItems);
router.post('/', requireRoles('supplier', 'admin'), catalogController.saveCatalogItem);
router.post('/:id/adjust', requireRoles('supplier', 'admin'), catalogController.adjustCatalogStock);
router.delete('/:id', requireRoles('supplier', 'admin'), catalogController.deleteCatalogItem);

export default router;
