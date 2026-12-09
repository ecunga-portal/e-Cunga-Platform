import type { CorsOptions } from 'cors';

/** Origins always allowed, plus CORS_ORIGINS (comma-separated) and CLIENT_URL from the environment. */
function buildAllowedOrigins() {
  const envList = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const clientUrl = String(process.env.CLIENT_URL || '').trim();
  const defaults = [
    'https://www.ecunga.com',
    'https://ecunga.com',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];
  return new Set([...defaults, ...envList, ...(clientUrl ? [clientUrl] : [])]);
}

/** Options for the `cors` middleware. */
export function buildCorsOptions(): CorsOptions {
  const allowedOrigins = buildAllowedOrigins();
  return {
    origin(origin, callback) {
      // Allow server-to-server and health checks with no Origin header.
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  };
}
