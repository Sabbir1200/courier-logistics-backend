interface CacheEntry {
  value: unknown
  expiresAt: number
}

const store = new Map<string, CacheEntry>()

export async function cacheGet<T>(key: string): Promise<T | null> {
  const entry = store.get(key)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    store.delete(key)
    return null
  }
  return entry.value as T
}

export async function cacheSet(
  key: string,
  value: unknown,
  ttlSeconds = 60,
): Promise<void> {
  store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 })
}

export async function cacheDelete(key: string): Promise<void> {
  store.delete(key)
}
