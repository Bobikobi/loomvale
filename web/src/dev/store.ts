// The developers' area store (public issue 727, stage 2). One small interface over a key-value store, so the accounts can move to
// the game's own database later by writing one adapter (DECISIONS.md, 2026-11-29). The adapter here is the Upstash Redis the
// site already links for the stage-1 counters. Without its two environment names there is no store: sign-in is closed.
import { Redis, errors } from '@upstash/redis';

export interface DevStore {
  get(key: string): Promise<string | null>;
  /** set a value; with `ttlSeconds` it expires, without it it stays */
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  /** SET NX: write only when the key is absent; true when it was written. This is what makes one taker per task. */
  setnx(key: string, value: string, ttlSeconds?: number): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  /** INCR; the first increment of a key also sets its expiry. Returns the new value. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  /** read and delete in one step: a value can be taken once (the state of a sign-in) */
  take(key: string): Promise<string | null>;
  /** SADD / SREM: true when the member was added / removed, false when nothing changed (this is what makes a double tap harmless) */
  sadd(key: string, member: string): Promise<boolean>;
  srem(key: string, member: string): Promise<boolean>;
  smembers(key: string): Promise<string[]>;
  /** HINCRBY: add `by` (may be negative) to a field and return the new value */
  hincrby(key: string, field: string, by: number): Promise<number>;
  hget(key: string, field: string): Promise<string | null>;
  hset(key: string, field: string, value: string): Promise<void>;
  hdel(key: string, ...fields: string[]): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
  /** MGET: the values of many keys in one command, in the order asked; a missing key is null */
  mget(keys: string[]): Promise<(string | null)[]>;
  hlen(key: string): Promise<number>;
  /** EXPIRE: the key goes away `ttlSeconds` from now (the store's own clock, no sweep job); a key that does not exist stays absent */
  expire(key: string, ttlSeconds: number): Promise<void>;
}

export function upstashDevStore(env: Record<string, string | undefined> = process.env): DevStore | null {
  // the Vercel Marketplace integration names the pair KV_REST_API_*; a database linked by hand, UPSTASH_REDIS_REST_*
  const url = env['UPSTASH_REDIS_REST_URL'] ?? env['KV_REST_API_URL'];
  const token = env['UPSTASH_REDIS_REST_TOKEN'] ?? env['KV_REST_API_TOKEN'];
  if (!url || !token) return null;
  let redis: Redis;
  try {
    redis = new Redis({ url, token, automaticDeserialization: false });
  } catch (error) {
    if (!(error instanceof errors.UrlError)) throw error;
    // The SDK includes the configured URL in its error message.
    console.warn('Developers’ area Redis REST URL is invalid. The store is unavailable.');
    return null;
  }
  return {
    async get(key) {
      return (await redis.get<string | null>(key)) ?? null;
    },
    async set(key, value, ttlSeconds) {
      if (ttlSeconds) await redis.set(key, value, { ex: ttlSeconds });
      else await redis.set(key, value);
    },
    async setnx(key, value, ttlSeconds) {
      const done = ttlSeconds ? await redis.set(key, value, { nx: true, ex: ttlSeconds }) : await redis.set(key, value, { nx: true });
      return done === 'OK';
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
    async sadd(key, member) {
      return (await redis.sadd(key, member)) === 1;
    },
    async srem(key, member) {
      return (await redis.srem(key, member)) === 1;
    },
    async smembers(key) {
      return (await redis.smembers(key)).map(String);
    },
    async hincrby(key, field, by) {
      return await redis.hincrby(key, field, by);
    },
    async hget(key, field) {
      return (await redis.hget<string | null>(key, field)) ?? null;
    },
    async hset(key, field, value) {
      await redis.hset(key, { [field]: value });
    },
    async hdel(key, ...fields) {
      if (fields.length) await redis.hdel(key, ...fields);
    },
    async hgetall(key) {
      const all = await redis.hgetall<Record<string, string>>(key);
      return all ? Object.fromEntries(Object.entries(all).map(([f, v]) => [f, String(v)])) : {};
    },
    async mget(keys) {
      if (!keys.length) return [];
      return (await redis.mget<(string | null)[]>(...keys)).map((v) => (v === null || v === undefined ? null : String(v)));
    },
    async hlen(key) {
      return await redis.hlen(key);
    },
    async expire(key, ttlSeconds) {
      await redis.expire(key, ttlSeconds);
    },
  };
}
