// The developers' area store (public issue 727, stage 2). One small interface over a key-value store, so the accounts can move to
// the game's own database later by writing one adapter (DECISIONS.md, 2026-11-29). The adapter here is the Upstash Redis the
// site already links for the stage-1 counters. Without its two environment names there is no store: sign-in is closed.
import { Redis } from '@upstash/redis';

export interface DevStore {
  get(key: string): Promise<string | null>;
  /** set a value; with `ttlSeconds` it expires, without it it stays */
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  /** INCR; the first increment of a key also sets its expiry. Returns the new value. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  /** read and delete in one step: a value can be taken once (the state of a sign-in) */
  take(key: string): Promise<string | null>;
}

export function upstashDevStore(env: Record<string, string | undefined> = process.env): DevStore | null {
  // the Vercel Marketplace integration names the pair KV_REST_API_*; a database linked by hand, UPSTASH_REDIS_REST_*
  const url = env['UPSTASH_REDIS_REST_URL'] ?? env['KV_REST_API_URL'];
  const token = env['UPSTASH_REDIS_REST_TOKEN'] ?? env['KV_REST_API_TOKEN'];
  if (!url || !token) return null;
  const redis = new Redis({ url, token, automaticDeserialization: false });
  return {
    async get(key) {
      return (await redis.get<string | null>(key)) ?? null;
    },
    async set(key, value, ttlSeconds) {
      if (ttlSeconds) await redis.set(key, value, { ex: ttlSeconds });
      else await redis.set(key, value);
    },
    async del(...keys) {
      if (keys.length) await redis.del(...keys);
    },
    async incr(key, ttlSeconds) {
      const [n] = await redis.pipeline().incr(key).expire(key, ttlSeconds, 'NX').exec<[number, number]>();
      return n;
    },
    async take(key) {
      return (await redis.getdel<string | null>(key)) ?? null;
    },
  };
}
