import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import * as departmentController from '../controllers/department.controller.js';

/** /api/departments — the company's departments. Everyone on staff can read; supervisors and admins manage. */
const router = Router();

router.use(requireAuth);

router.get('/', requireRoles('admin', 'supervisor', 'clerk', 'accountant'), departmentController.list);
router.post('/', requireRoles('admin', 'supervisor'), departmentController.create);
router.patch('/:id', requireRoles('admin', 'supervisor'), departmentController.update);
router.delete('/:id', requireRoles('admin', 'supervisor'), departmentController.remove);

export default router;
