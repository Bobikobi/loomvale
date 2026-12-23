import { afterEach, expect, it, vi } from 'vitest';
import { s1Keys } from '@game/schema/s1';
import { readUsage, upstashReader } from '../../src/hub/usage';

const ID = 'core/old-bridge';
const NOW = new Date('2026-11-29T12:00:00Z');

function readerWithReports(scores: number[], legacy: string[], legacyExpiry = NOW.getTime() + 1000) {
  const fetcher = vi.fn(async (_url: string, request: RequestInit) => {
    const body = JSON.parse(request.body as string);
    const batched = Array.isArray(body[0]);
    const commands = (batched ? body : [body]) as string[][];
    const results = commands.map(([command, ...keys]) => {
      if (command === 'mget') return { result: keys.map(() => null) };
      if (command === 'smembers') return { result: [] };
      if (command === 'llen') {
        expect(keys).toEqual([s1Keys.reports(ID)]);
        return { result: Date.now() < legacyExpiry ? legacy.length : 0 };
      }
      const [key, min, max] = keys;
      expect([command, key, min, max]).toEqual(['zcount', s1Keys.reportExpiries(ID), expect.stringMatching(/^\(\d+$/), '+inf']);
      return { result: scores.filter((score) => score > Number(min!.slice(1))).length };
    });
    return Response.json(batched ? results : results[0]);
  });
  vi.stubGlobal('fetch', fetcher);
  return upstashReader({ KV_REST_API_URL: 'https://redis.example', KV_REST_API_READ_ONLY_TOKEN: 'test' })!;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('counts only live sorted-set reports, excluding those expiring at or before the read', async () => {
  const now = NOW.getTime();
  const reader = readerWithReports([now - 1000, now, now + 1000], []);
  const { usage } = await readUsage(reader, [ID], NOW);
  expect(usage.extensions[ID]?.reports).toBe(1);
  expect((await readUsage(reader, [ID], new Date(now + 1000))).usage.extensions[ID]?.reports).toBe(0);
});

it('counts a legacy plain string until the list key expires', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const reader = readerWithReports([], ['old free text']);
  expect((await readUsage(reader, [ID], new Date())).usage.extensions[ID]?.reports).toBe(1);
  vi.setSystemTime(NOW.getTime() + 1000);
  expect((await readUsage(reader, [ID], new Date())).usage.extensions[ID]?.reports).toBe(0);
});

it('caps the combined count while the legacy list and sorted set coexist', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const reader = readerWithReports(Array<number>(49).fill(NOW.getTime() + 2000), ['first', 'second']);
  expect((await readUsage(reader, [ID], NOW)).usage.extensions[ID]?.reports).toBe(50);
});
