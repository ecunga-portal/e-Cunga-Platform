/** Fallback for any request that matched no route. */
export function notFound(_req, res) {
  res.status(404).json({ error: 'Route not found.' });
}

/** Last-resort error handler: logs the error and hides details from the client. */
export function errorHandler(error, _req, res, _next) {
  console.error(error);
  res.status(500).json({ error: 'Unexpected server error.' });
}
