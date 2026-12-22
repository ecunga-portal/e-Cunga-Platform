/**
 * Keep-alive self-ping (prevents Render free tier cold starts).
 * Pings API_URL + /api/health every 13 minutes. Disabled when NODE_ENV=development
 * or API_URL is unset.
 */
export function startKeepAlive() {
  if (process.env.NODE_ENV === 'development') return;
  const selfUrl = process.env.API_URL?.trim();
  if (!selfUrl) return;

  const PING_INTERVAL_MS = 13 * 60 * 1000; // 13 min — under Render's 15-min idle timeout
  const pingHealth = () => {
    const healthUrl = `${selfUrl.replace(/\/$/, '')}/api/health`;
    fetch(healthUrl, { signal: AbortSignal.timeout(8000) })
      .then((r) => r.ok && console.log(`[keep-alive] ping ok — ${new Date().toISOString()}`))
      .catch((e) => console.warn('[keep-alive] ping failed:', e.message));
  };
  // First ping after 1 minute, then every 13 minutes
  setTimeout(() => {
    pingHealth();
    setInterval(pingHealth, PING_INTERVAL_MS);
  }, 60 * 1000);
  console.log(`[keep-alive] Self-ping active → ${selfUrl.replace(/\/$/, '')}/api/health every 13 min`);
}
