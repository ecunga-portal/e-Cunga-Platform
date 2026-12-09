import NodeCache from 'node-cache';

// Initialize cache with default TTL of 5 minutes (300 seconds)
const cache = new NodeCache({ stdTTL: 300, checkperiod: 60 });

/**
 * Cache utility functions
 */
const cacheUtil = {
  get: <T>(key: string) => cache.get<T>(key),
  set: <T>(key: string, value: T, ttl?: number) => (ttl === undefined ? cache.set(key, value) : cache.set(key, value, ttl)),
  del: (key: string) => cache.del(key),
  flush: () => cache.flushAll(),
  keys: () => cache.keys(),

  /** Returns the cached value for `key`, or runs `fn` and caches its result. */
  async wrap<T>(key: string, fn: () => Promise<T>, ttl?: number): Promise<T> {
    const cached = cache.get<T>(key);
    if (cached !== undefined) return cached;

    const result = await fn();
    cacheUtil.set(key, result, ttl);
    return result;
  },
};

export default cacheUtil;
export { cache };
