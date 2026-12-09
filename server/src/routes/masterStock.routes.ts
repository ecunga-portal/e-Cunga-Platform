import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { cacheMiddleware } from '../middleware/cache.js';
import * as masterStockController from '../controllers/masterStock.controller.js';

/** /api/master-stock — shared master catalog of stock items. */
const router = Router();

router.use(requireAuth);

router.get('/trending', cacheMiddleware(120), masterStockController.listTrendingItems);
router.get('/', cacheMiddleware(120), masterStockController.listMasterStockItems);
router.post('/', requireRoles('admin'), masterStockController.createMasterStockItem);

export default router;
