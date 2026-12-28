import { afterEach, expect, it, vi } from 'vitest';
import { s1Keys } from '@game/schema/s1';
import { FRAME_EDGES_MS } from '../../../game/src/device';
import { LATE_FROM, LATE_MS, readFrames, readUsage, upstashReader, type UsageReader } from '../../src/hub/usage';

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

function framesReader(values: Record<string, number>): UsageReader {
  return { counts: async (keys) => keys.map((k) => values[k] ?? null), members: async () => [], reportCounts: async (ids) => ids.map(() => 0) };
}

it('late begins at the edge the game counts by, past one frame at 60 a second', () => {
  expect(FRAME_EDGES_MS[LATE_FROM - 1]).toBe(LATE_MS);
  expect(LATE_MS).toBeGreaterThan(1000 / 60);
});

it('tells the late frames by week and by chip class, sessions in full tens and small groups left out', async () => {
  const [now, before] = ['2026-W51', '2026-W50'];
  const frames = await readFrames(
    framesReader({
      // 14 sessions on integrated chips this week: 900 frames on time, 100 late (the ranges from 18.5 ms up)
      [s1Keys.framesGpu(now, 'integrated')]: 14,
      [s1Keys.framesHist(now, 'integrated', 5)]: 900,
      [s1Keys.framesHist(now, 'integrated', 6)]: 60,
      [s1Keys.framesHist(now, 'integrated', 11)]: 40,
      // 9 on phones this week and 9 the week before: neither week alone tells the class, the two together do
      [s1Keys.framesGpu(now, 'mobile')]: 9,
      [s1Keys.framesHist(now, 'mobile', 7)]: 1000,
      [s1Keys.framesGpu(before, 'mobile')]: 9,
      [s1Keys.framesHist(before, 'mobile', 1)]: 1000,
      // one session is never told
      [s1Keys.framesGpu(now, 'discrete')]: 1,
    }),
    [now, before],
  );
  expect(frames).toEqual({
    late_ms: 18.5,
    weeks: [{ week: now, sessions: 20, late_pct: 55 }],
    classes: [
      { gpu: 'mobile', sessions: 10, late_pct: 50 },
      { gpu: 'integrated', sessions: 10, late_pct: 10 },
    ],
  });
});

it('keeps the other counts when the frame counts cannot be read', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const reader: UsageReader = {
    counts: async (keys) => (keys.some((k) => k.includes(':frames:')) ? Promise.reject(new Error('timeout')) : keys.map(() => 3)),
    members: async () => [],
    reportCounts: async (ids) => ids.map(() => 0),
  };
  const { usage } = await readUsage(reader, [ID], NOW);
  expect(usage.extensions[ID]?.visits).toBe(12);
  expect(usage.frames).toBeUndefined();
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});
