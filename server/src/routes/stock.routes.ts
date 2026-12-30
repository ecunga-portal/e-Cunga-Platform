import { Router } from 'express';
import { requireAuth, requireRoles, requirePermission } from '../middleware/auth.js';
import * as stockController from '../controllers/stock.controller.js';

/** /api/stock — inventory items, consumption and edit requests. */
const router = Router();

router.use(requireAuth);

router.get('/', requirePermission('inventory:read', 'inventory:write'), stockController.listStockItems);
router.get('/stock-edit-requests', requireRoles('supervisor', 'admin', 'clerk'), stockController.listStockEditRequests);
router.post('/stock-edit-requests/:id/review', requireRoles('supervisor', 'admin'), stockController.reviewStockEditRequest);
router.get('/:id', requirePermission('inventory:read', 'inventory:write'), stockController.getStockItem);
router.post('/', requireRoles('clerk', 'supervisor', 'admin'), requirePermission('inventory:write'), stockController.createStockItem);
router.post('/:id/consume', requireRoles('clerk', 'admin'), requirePermission('inventory:write'), stockController.consumeStockItem);
router.post('/:id/restock', requireRoles('clerk', 'admin'), requirePermission('inventory:write'), stockController.restockStockItem);
router.patch('/:id', requireRoles('clerk', 'supervisor', 'admin'), requirePermission('inventory:write'), stockController.updateStockItem);
router.delete('/:id', requireRoles('clerk', 'supervisor', 'admin'), requirePermission('inventory:write'), stockController.deleteStockItem);

export default router;
