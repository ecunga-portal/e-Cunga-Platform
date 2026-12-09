/**
 * Message of a caught value. `catch` receives `unknown`: usually an `Error`, but some SDKs
 * (e.g. Cloudinary) reject with plain `{ message }` objects. Mirrors `err?.message || fallback`.
 */
export function errorMessage(error: unknown, fallback = ''): string {
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message || fallback;
  }
  return fallback;
}
