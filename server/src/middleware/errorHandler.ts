import type { NextFunction, Request, Response } from 'express';

/** Fallback for any request that matched no route. */
export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: 'Route not found.' });
}

/** Last-resort error handler: logs the error and hides details from the client. */
export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  console.error(error);
  res.status(500).json({ error: 'Unexpected server error.' });
}
