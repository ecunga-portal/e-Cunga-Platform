import type { Request } from 'express';

/** Helpers for reading the authenticated user's context off an Express request (after requireAuth). */

/** Signed-in user's company id, always as a string ('' when missing). */
export function companyId(req: Request) {
  return String(req.user?.companyId || '');
}

/** Signed-in user's company id exactly as stored on the session (no coercion). */
export function sessionCompanyId(req: Request) {
  return req.user.companyId;
}
