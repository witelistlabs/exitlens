type CacheEntry = { expires: number; value: unknown };

const memory = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

/** In-memory TTL cache. Identical calls that overlap share one request. Failures are not cached. */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memory.get(key);
  const now = Date.now();
  if (hit && hit.expires > now) return hit.value as T;
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const promise = load()
    .then((value) => {
      memory.set(key, { expires: Date.now() + ttlMs, value });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}
