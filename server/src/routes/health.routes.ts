import { Router } from 'express';
import type { DatabaseStatus } from '../config/database.js';
import * as healthController from '../controllers/health.controller.js';

/** Root info + health probes (mounted at the app root, no auth). */
export default function healthRoutes(database: DatabaseStatus) {
  const router = Router();
  const healthHandler = healthController.getHealth(database);

  router.get('/', healthController.getServiceInfo);
  router.get('/health', healthHandler);
  router.get('/api/health', healthHandler);
  router.head('/health', healthController.headHealth);
  router.head('/api/health', healthController.headHealth);

  return router;
}
