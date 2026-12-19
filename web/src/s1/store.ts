// The Upstash Redis store of the stage-1 service. Without the two environment names there is no store: the
// endpoints still validate and answer, with 503 once a request is valid.
import { randomUUID } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { S1_REPORTS_KEPT, S1_REPORT_TTL_S, s1Keys } from '@game/schema/s1';
import type { S1Store } from './handler';

function upstashRedis(env: Record<string, string | undefined>): Redis | null {
  // the Vercel Marketplace integration names the pair KV_REST_API_*; a database linked by hand, UPSTASH_REDIS_REST_*
  const url = env['UPSTASH_REDIS_REST_URL'] ?? env['KV_REST_API_URL'];
  const token = env['UPSTASH_REDIS_REST_TOKEN'] ?? env['KV_REST_API_TOKEN'];
  return url && token ? new Redis({ url, token }) : null;
}

/** One-time cutover for untimestamped lists, including records that receive no further reports. */
export async function expireLegacyReports(cutover: Date, env: Record<string, string | undefined> = process.env): Promise<void> {
  const deadline = cutover.getTime() + S1_REPORT_TTL_S * 1000;
  if (!Number.isFinite(deadline)) throw new Error('A valid report cutover time is required.');
  const redis = upstashRedis(env);
  if (!redis) throw new Error('The report cutover needs the Upstash URL and write token.');
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, { match: s1Keys.reports('*'), count: 100, type: 'list' });
    if (keys.length) {
      const pipe = redis.pipeline();
      for (const key of keys) pipe.pexpireat(key, deadline, 'LT');
      await pipe.exec();
    }
    cursor = next;
  } while (cursor !== '0');
}

export function upstashStore(env: Record<string, string | undefined> = process.env): S1Store | null {
  const redis = upstashRedis(env);
  if (!redis) return null;
  return {
    async incr(key, ttlSeconds) {
      // NX: the expiry is set when the key has none, so a retry after a failed EXPIRE still sets it
      const [n] = await redis.pipeline().incr(key).expire(key, ttlSeconds, 'NX').exec<[number, number]>();
      return n;
    },
    async incrbyMany(entries, ttlSeconds) {
      const pipe = redis.pipeline();
      for (const [key, by] of entries) pipe.incrby(key, by).expire(key, ttlSeconds, 'NX');
      await pipe.exec();
    },
    async sadd(key, member, ttlSeconds) {
      await redis.pipeline().sadd(key, member).expire(key, ttlSeconds, 'NX').exec();
    },
    async pushReport(id, text, expiresAt) {
      const key = s1Keys.reportExpiries(id);
      const now = expiresAt - S1_REPORT_TTL_S * 1000;
      // Sort equal scores by write order within this process and give duplicate text distinct members.
      const member = `${process.hrtime.bigint().toString().padStart(20, '0')}-${randomUUID()}:${text}`;
      // Establish a deadline on a new key, then extend it only if this report expires later.
      // Concurrent requests can reach Redis out of timestamp order.
      await redis.pipeline()
        .zremrangebyscore(key, '-inf', now)
        .zadd(key, { score: expiresAt, member })
        .zremrangebyrank(key, 0, -S1_REPORTS_KEPT - 1)
        .pexpireat(key, expiresAt, 'NX')
        .pexpireat(key, expiresAt, 'GT')
        .exec();
    },
  };
}
