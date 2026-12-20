/**
 * The bodies of the stage-1 service (docs/team/GRUNT.md, item 17; DECISIONS.md 2026-10-07): four POST
 * endpoints under /api/s1/ that count visits, pickups and stops and keep short reports, with no identity.
 * The key names live here too, so the endpoints that write them and `pnpm hub:data` that reads them agree.
 */
import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { Id } from './index';

/** A record seen or picked up: `visit` and `pickup` carry the same body. */
export const S1Record = Type.Object({ id: Id }, { additionalProperties: false, description: 'Body of POST /api/s1/visit and /api/s1/pickup.' });

export const S1Stop = Type.Object(
  { step: Type.String({ pattern: '^[a-z0-9_./:-]+$', minLength: 1, maxLength: 80, description: 'The opening step the player reached.' }) },
  { additionalProperties: false, description: 'Body of POST /api/s1/stop.' },
);

export const S1_REPORT_MAX = 240;
export const S1Report = Type.Object(
  { id: Id, text: Type.String({ minLength: 1, maxLength: S1_REPORT_MAX, description: 'A short note on the record. Kept as typed, so it is never shown unreviewed.' }) },
  { additionalProperties: false, description: 'Body of POST /api/s1/report.' },
);

/** The coarse classes of the machine, decided on the client (game/src/device.ts gpuClassOf): the renderer's own name never leaves the page. */
export const S1_GPU_CLASSES = ['software', 'mobile', 'integrated', 'discrete', 'unknown'] as const;
/** The canvas by its pixel count, in six steps (game/src/device.ts canvasClassOf): never the exact width and height. */
export const S1_SIZE_CLASSES = ['under-0.3mp', 'to-0.9mp', 'to-2.1mp', 'to-3.7mp', 'to-8.3mp', 'over-8.3mp'] as const;
/** The frame-time ranges, 12 of them (game/src/device.ts FRAME_EDGES_MS). */
export const S1_FRAME_BUCKETS = 12;
/** A body is refused unless its counts add up to at least this many frames (the game sends once, after 1800 of them: game/src/perf.ts FRAMES_SENT_AT). */
export const S1_FRAMES_MIN = 600;
/** ...and at most this many: the game sends exactly 1800, so a body far over it is not a session. */
export const S1_FRAMES_MAX = 2000;

const GpuClass = Type.Union(S1_GPU_CLASSES.map((v) => Type.Literal(v)));
const SizeClass = Type.Union(S1_SIZE_CLASSES.map((v) => Type.Literal(v)));

export const S1Frames = Type.Object(
  {
    gpu: GpuClass,
    size: SizeClass,
    hist: Type.Array(Type.Integer({ minimum: 0, maximum: 100_000 }), { minItems: S1_FRAME_BUCKETS, maxItems: S1_FRAME_BUCKETS, description: 'Frames of play seen in each frame-time range.' }),
  },
  { additionalProperties: false, description: 'Body of POST /api/s1/frames: one session, once, as counts only.' },
);

export type S1Record = Static<typeof S1Record>;
export type S1Stop = Static<typeof S1Stop>;
export type S1Report = Static<typeof S1Report>;
export type S1Frames = Static<typeof S1Frames>;

/** The four endpoints and the body each takes. */
export const S1_ENDPOINTS = { visit: S1Record, pickup: S1Record, stop: S1Stop, report: S1Report, frames: S1Frames } as const;
export type S1Endpoint = keyof typeof S1_ENDPOINTS;

export const S1_SCHEMAS = { 's1-record': S1Record, 's1-stop': S1Stop, 's1-report': S1Report, 's1-frames': S1Frames } as const;

/** True when `body` fits the endpoint's schema. */
export function s1Valid(endpoint: S1Endpoint, body: unknown): boolean {
  if (!Value.Check(S1_ENDPOINTS[endpoint], body)) return false;
  // a report of fewer frames than the minimum says nothing and is only a fingerprint of a short visit
  if (endpoint === 'frames') {
    const sum = (body as S1Frames).hist.reduce((a, b) => a + b, 0);
    return sum >= S1_FRAMES_MIN && sum <= S1_FRAMES_MAX;
  }
  return true;
}

/** Counters live in weekly windows; a key outlives its window by about three months and then goes. */
export const S1_COUNTER_TTL_S = 100 * 24 * 3600;
export const S1_RATE_LIMIT = 30;
export const S1_RATE_TTL_S = 60;
export const S1_REPORTS_KEPT = 50;
export const S1_REPORT_TTL_S = 90 * 24 * 3600;

/** "2026-W41": the ISO week of a UTC instant. */
export function s1Window(at: Date): string {
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export const s1Keys = {
  visits: (window: string, id: string) => `s1:${window}:visits:${id}`,
  pickups: (window: string, id: string) => `s1:${window}:pickups:${id}`,
  stops: (window: string, step: string) => `s1:${window}:stops:${step}`,
  /** the steps seen in a window, so the reader needs no scan */
  steps: (window: string) => `s1:${window}:steps`,
  /** Legacy plain-string list, retired at the cutover deadline. */
  reports: (id: string) => `s1:reports:${id}`,
  /** Sorted set of reports scored by their absolute expiry in milliseconds. */
  reportExpiries: (id: string) => `s1:report-expiries:${id}`,
  /** Counters only, by one dimension each (never the cross of GPU class and size): sessions by class, by size, and frames by class and range. */
  framesGpu: (window: string, gpu: string) => `s1:${window}:frames:gpu:${gpu}`,
  framesSize: (window: string, size: string) => `s1:${window}:frames:size:${size}`,
  framesHist: (window: string, gpu: string, bucket: number) => `s1:${window}:frames:hist:${gpu}:${bucket}`,
  rate: (ipHash: string, minute: number) => `s1:rl:${ipHash}:${minute}`,
} as const;
