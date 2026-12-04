type CacheEntry = { expires: number; value: unknown };

const memory = new Map<string, CacheEntry>();

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memory.get(key);
  const now = Date.now();
  if (hit && hit.expires > now) return hit.value as T;
  const value = await load();
  memory.set(key, { expires: now + ttlMs, value });
  return value;
}
