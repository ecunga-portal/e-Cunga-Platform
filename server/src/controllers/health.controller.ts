import type { Request, Response } from 'express';
import type { DatabaseStatus } from '../config/database.js';

/** GET / — tells visitors this host is the API, not the web app. */
export function getServiceInfo(_req: Request, res: Response) {
  const clientUrl = process.env.CLIENT_URL?.trim();
  res.json({
    service: 'e-Cunga Portal API',
    message: 'This host serves the REST API only. Open the SPA for the web app.',
    ...(clientUrl && { frontend: clientUrl }),
    health: '/api/health',
  });
}

/** GET /health, /api/health — liveness + database / Cloudinary status. */
export function getHealth(database: DatabaseStatus) {
  return async function healthHandler(_req: Request, res: Response) {
    let cloudinary = 'off';
    try {
      const { isCloudinaryConfigured } = await import('../config/cloudinary.js');
      cloudinary = isCloudinaryConfigured() ? 'ready' : 'off';
    } catch {
      cloudinary = 'off';
    }
    res.json({
      ok: true,
      service: 'ecunga-api',
      timestamp: new Date().toISOString(),
      mode: database.connected ? 'database' : 'demo',
      message: database.reason,
      cloudinary,
    });
  };
}

/** HEAD /health, /api/health — cheap probe for uptime monitors. */
export function headHealth(_req: Request, res: Response) {
  res.status(200).end();
}
