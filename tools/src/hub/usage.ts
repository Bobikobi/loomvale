/**
 * The `usage` section of hub-data (docs/team/GRUNT.md, item 17): the stage-1 service's counters, read with the
 * Upstash environment names (or the read-only token). Without them `usage` and `sources.usage` stay null, and a section whose source
 * is missing is never guessed. The keys are the ones the endpoints write (schema/src/s1.ts).
 */
import { Redis } from '@upstash/redis';
import { S1_FRAME_BUCKETS, S1_GPU_CLASSES, S1_REPORTS_KEPT, s1Keys, s1Window } from '@game/schema/s1';
import type { HubFrames, HubUsage } from '@game/schema/hub';

/** Four weekly windows are summed, newest first. */
export const USAGE_WINDOWS = 4;
const MAX_STEPS = 200;
/** The first range of the frame counts (game/src/device.ts FRAME_EDGES_MS) that is late at 60 a second, and where it starts: 16.7 ms lies inside the range before it. */
export const LATE_FROM = 6;
export const LATE_MS = 18.5;
/** Under this many sessions a group is not told: it says little, and it could be one person. Above it, sessions are told in full tens. */
export const FRAMES_LEAST = 10;

/** What the reader needs from Redis. */
export interface UsageReader {
  /** the values of the keys, null where a key is missing */
  counts(keys: string[]): Promise<(number | null)[]>;
  members(key: string): Promise<string[]>;
  reportCounts(ids: readonly string[], now: Date): Promise<number[]>;
}

export function upstashReader(env: NodeJS.ProcessEnv = process.env): UsageReader | null {
  // the Vercel Marketplace integration names the pair KV_REST_API_*; a database linked by hand, UPSTASH_REDIS_REST_*.
  // Reading needs no write right: the hourly loop run holds only the read-only token (GRUNT item 14). An empty
  // value counts as missing, since a workflow passes an unset secret as ''
  const url = env['UPSTASH_REDIS_REST_URL'] || env['KV_REST_API_URL'];
  const token = env['UPSTASH_REDIS_REST_TOKEN'] || env['KV_REST_API_TOKEN'] || env['KV_REST_API_READ_ONLY_TOKEN'];
  if (!url || !token) return null;
  const redis = new Redis({ url, token });
  return {
    async counts(keys) {
      if (keys.length === 0) return [];
      return (await redis.mget<(number | string | null)[]>(...keys)).map((v) => (v === null ? null : Number(v)));
    },
    members: (key) => redis.smembers(key),
    async reportCounts(ids, now) {
      if (ids.length === 0) return [];
      const pipe = redis.pipeline();
      const afterNow = `(${now.getTime()}` as const;
      for (const id of ids) pipe.llen(s1Keys.reports(id)).zcount(s1Keys.reportExpiries(id), afterNow, '+inf');
      const results = await pipe.exec<number[]>();
      // Legacy lists retain their own deadline and share the cap while they coexist with sorted sets.
      return ids.map((_, i) => Math.min(results[2 * i]! + results[2 * i + 1]!, S1_REPORTS_KEPT));
    },
  };
}

/** The windows read, newest first, for an instant. */
export function usageWindows(now: Date): string[] {
  return Array.from({ length: USAGE_WINDOWS }, (_, i) => s1Window(new Date(now.getTime() - i * 7 * 86_400_000)));
}

const sum = (rows: (number | null)[][], i: number): number => rows.reduce((total, row) => total + (row[i] ?? 0), 0);

/** The players' frame times of the windows: how many frames came late, by week and by class of graphics chip. */
export async function readFrames(reader: UsageReader, windows: readonly string[]): Promise<HubFrames> {
  const buckets = Array.from({ length: S1_FRAME_BUCKETS }, (_, i) => i);
  // per window and class: the sessions, then its twelve ranges
  const rows = await Promise.all(windows.map((w) => reader.counts(S1_GPU_CLASSES.flatMap((gpu) => [s1Keys.framesGpu(w, gpu), ...buckets.map((i) => s1Keys.framesHist(w, gpu, i))]))));
  const cell = (w: number, c: number) => {
    const at = c * (S1_FRAME_BUCKETS + 1);
    const hist = rows[w]!.slice(at + 1, at + 1 + S1_FRAME_BUCKETS).map((n) => n ?? 0);
    return { sessions: rows[w]![at] ?? 0, frames: hist.reduce((a, b) => a + b, 0), late: hist.slice(LATE_FROM).reduce((a, b) => a + b, 0) };
  };
  const told = (cells: ReturnType<typeof cell>[]) => {
    const total = cells.reduce((a, b) => ({ sessions: a.sessions + b.sessions, frames: a.frames + b.frames, late: a.late + b.late }));
    if (total.sessions < FRAMES_LEAST || total.frames === 0) return [];
    return [{ sessions: Math.floor(total.sessions / 10) * 10, late_pct: Math.round((100 * total.late) / total.frames) }];
  };
  return {
    late_ms: LATE_MS,
    weeks: windows.flatMap((week, w) => told(S1_GPU_CLASSES.map((_, c) => cell(w, c))).map((t) => ({ week, ...t }))),
    classes: S1_GPU_CLASSES.flatMap((gpu, c) => told(windows.map((_, w) => cell(w, c))).map((t) => ({ gpu, ...t }))),
  };
}

/** The usage of the given records and of every step seen in the windows. */
export async function readUsage(reader: UsageReader, ids: readonly string[], now: Date): Promise<{ usage: HubUsage; window_days: number }> {
  const windows = usageWindows(now);
  const visits = await Promise.all(windows.map((w) => reader.counts(ids.map((id) => s1Keys.visits(w, id)))));
  const pickups = await Promise.all(windows.map((w) => reader.counts(ids.map((id) => s1Keys.pickups(w, id)))));
  const reports = await reader.reportCounts(ids, now);

  const stepSets = await Promise.all(windows.map((w) => reader.members(s1Keys.steps(w))));
  const steps = [...new Set(stepSets.flat())].filter((s) => /^[a-z0-9_./:-]{1,80}$/.test(s)).sort().slice(0, MAX_STEPS);
  const stops = await Promise.all(windows.map((w) => reader.counts(steps.map((s) => s1Keys.stops(w, s)))));

  // the frame rows are an extra: a read of them that fails leaves them out and keeps the rest
  const frames = await readFrames(reader, windows).catch((error: unknown) => {
    console.warn(`warning: the frame counts could not be read, so the hub shows none: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  });

  const extensions: HubUsage['extensions'] = {};
  ids.forEach((id, i) => {
    extensions[id] = { visits: sum(visits, i), pickups: sum(pickups, i), reports: reports[i] ?? 0 };
  });
  const window_days = USAGE_WINDOWS * 7;
  return {
    window_days,
    usage: {
      since: new Date(now.getTime() - window_days * 86_400_000).toISOString(),
      until: now.toISOString(),
      extensions,
      stops: steps.map((step, i) => ({ step, players: sum(stops, i) })).filter((s) => s.players > 0),
      ...(frames ? { frames } : {}),
    },
  };
}
