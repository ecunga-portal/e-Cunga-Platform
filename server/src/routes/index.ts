import { Router, type Express } from 'express';
import type { DatabaseStatus } from '../config/database.js';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import contactRoutes from './contact.routes.js';
import newsletterRoutes from './newsletter.routes.js';

/**
 * Single place where every API router is mounted.
 *
 * - Always available: health, auth, contact, newsletter.
 * - Database-backed: loaded lazily, only when MongoDB is connected. In demo mode
 *   (no database) they answer 503 instead.
 */

/** Routers that need MongoDB. Path → lazy module loader. */
const DATABASE_ROUTES: ReadonlyArray<readonly [path: string, load: () => Promise<{ default: Router }>]> = [
  ['/api/public', () => import('./public.routes.js')],
  ['/api/database', () => import('./database.routes.js')],
  ['/api/portal', () => import('./portal.routes.js')],
  ['/api/stock', () => import('./stock.routes.js')],
  ['/api/requisitions', () => import('./requisitions.routes.js')],
  ['/api/company', () => import('./company.routes.js')],
  ['/api/workspace', () => import('./workspace.routes.js')],
  ['/api/registrations', () => import('./registrations.routes.js')],
  ['/api/messages', () => import('./messages.routes.js')],
  ['/api/master-stock', () => import('./masterStock.routes.js')],
  ['/api/chat', () => import('./chat.routes.js')],
  ['/api/media', () => import('./media.routes.js')],
  ['/api/notifications', () => import('./notifications.routes.js')],
  ['/api/catalog', () => import('./catalog.routes.js')],
  ['/api/supplier-directory', () => import('./supplierDirectory.routes.js')],
  ['/api/team', () => import('./team.routes.js')],
  ['/api/departments', () => import('./department.routes.js')],
  ['/api/activity', () => import('./activity.routes.js')],
  ['/api/invoices', () => import('./invoices.routes.js')],
  ['/api/insights', () => import('./insights.routes.js')],
  ['/api/admin', () => import('./admin.routes.js')],
];

const DB_MESSAGE = 'Database-backed routes are disabled in demo mode.';

function unavailableRouter(message: string) {
  const router = Router();
  router.use((_req, res) => {
    res.status(503).json({ error: message });
  });
  return router;
}

/** Root info + health checks (registered before anything else). */
export function registerHealthRoutes(app: Express, database: DatabaseStatus) {
  app.use(healthRoutes(database));
}

/** Public routes that work with or without a database. */
export function registerPublicRoutes(app: Express) {
  app.use('/api/contact', contactRoutes);
  app.use('/api/newsletter', newsletterRoutes);
  app.use('/api/auth', authRoutes);
}

/** DB-backed routes, or 503 placeholders when running in demo mode. */
export async function registerDatabaseRoutes(app: Express, database: DatabaseStatus) {
  if (!database.connected) {
    for (const [path] of DATABASE_ROUTES) {
      app.use(path, unavailableRouter(DB_MESSAGE));
    }
    return;
  }

  const modules = await Promise.all(DATABASE_ROUTES.map(([, load]) => load()));
  DATABASE_ROUTES.forEach(([path], i) => {
    app.use(path, modules[i].default);
  });
}
