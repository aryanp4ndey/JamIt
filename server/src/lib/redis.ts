import { Redis } from "@upstash/redis";

let redis: Redis | null = null;
let cachedKey = "";

export function getRedis(): Redis | null {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!redisUrl || !redisToken) return null;

  const nextKey = `${redisUrl}|${redisToken}`;
  if (!redis || cachedKey !== nextKey) {
    redis = new Redis({ url: redisUrl, token: redisToken });
    cachedKey = nextKey;
  }
  return redis;
}
