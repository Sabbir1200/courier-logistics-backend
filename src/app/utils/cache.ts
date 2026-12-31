import Redis from "ioredis";
import config from "../config";

interface CacheEntry {
	value: unknown;
	expiresAt: number;
}

const memory = new Map<string, CacheEntry>();

let client: Redis | null = null;
let redisUnavailable = false;

/** Uses Redis when REDIS_URL is configured; falls back to in-memory otherwise. */
const getRedis = async (): Promise<Redis | null> => {
	if (!config.redis_url || redisUnavailable) return null;
	if (!client) {
		client = new Redis(config.redis_url, {
			lazyConnect: true,
			connectTimeout: 1000,
			maxRetriesPerRequest: 0,
			retryStrategy: () => null,
			enableOfflineQueue: false,
		});
		client.on("error", () => {
			redisUnavailable = true;
		});
	}
	if (client.status === "ready") return client;
	try {
		await client.connect();
		return client;
	} catch {
		redisUnavailable = true;
		return null;
	}
};

export async function cacheGet<T>(key: string): Promise<T | null> {
	const redis = await getRedis();
	if (redis) {
		try {
			const raw = await redis.get(key);
			return raw === null ? null : (JSON.parse(raw) as T);
		} catch {
			redisUnavailable = true;
		}
	}

	const entry = memory.get(key);
	if (!entry) return null;
	if (entry.expiresAt <= Date.now()) {
		memory.delete(key);
		return null;
	}
	return entry.value as T;
}

export async function cacheSet(
	key: string,
	value: unknown,
	ttlSeconds = 60,
): Promise<void> {
	const redis = await getRedis();
	if (redis) {
		try {
			await redis.set(key, JSON.stringify(value), "PX", ttlSeconds * 1000);
			return;
		} catch {
			redisUnavailable = true;
		}
	}
	memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function cacheDelete(key: string): Promise<void> {
	const redis = await getRedis();
	if (redis) {
		try {
			await redis.del(key);
		} catch {
			redisUnavailable = true;
		}
	}
	memory.delete(key);
}
