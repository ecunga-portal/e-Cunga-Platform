import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { rejectClientSuppliedCompany, requireSupervisorOrPlatformTenantAdmin } from '../middleware/workspace.js';
import * as workspaceController from '../controllers/workspace.controller.js';

/** /api/workspace — team members of the signed-in user's company. */
const router = Router();

router.use(requireAuth, requireRoles('admin', 'supervisor'), rejectClientSuppliedCompany, requireSupervisorOrPlatformTenantAdmin);

router.get('/users', workspaceController.listUsers);
router.post('/users/invite', workspaceController.inviteUser);
router.patch('/users/:id/toggle-active', workspaceController.toggleUserActive);
router.patch('/users/:id', workspaceController.updateUser);
router.delete('/users/:id', workspaceController.deleteUser);

export default router;
