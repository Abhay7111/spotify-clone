import { createClient } from 'redis';

export const redis = createClient({ url: process.env.REDIS_URL });
redis.on('error', (error) => console.error('Redis connection error:', error.message));

export async function connectRedis() {
  if (!redis.isOpen) await redis.connect();
}
