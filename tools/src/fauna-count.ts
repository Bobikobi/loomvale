/**
 * How many animals a player sees on a walk of the valley (public #963, HUNTING section 8).
 *
 * The valley's animals are the kernel's: `wildStep` over `map.creatures.spots`. This walks a figure along every path and
 * every round of `map.plan`, one tile at a time at the walk's pace, steps the world beside it, and at each tile counts the
 * animals the screen would draw (`wildShown`) inside four windows centred on the figure:
 *
 * - the phone screen, 844 x 390 px at one art pixel to one device pixel and 64 px a tile: 13 x 6 tiles;
 * - the full frame, 1920 x 1080 at the same scale: 30 x 17 tiles (STYLE 1);
 * - each of them again with the near ring, `RING` tiles more on every side (a hare's notice distance).
 *
 * Each animal is one of three groups: ambient (no `hunt`), huntable (danger 0), hostile (danger above 0). The count is at
 * a day hour (default 10:00) and at night (default 23:00), since day kinds are gone to ground in the dark.
 *
 * Also counted: how many animals stand inside the wake ring and not taken (`wild.wake_tiles`) against `wild.awake_max`, so
 * the report says whether the cap on stepped animals binds at the count the content holds.
 *
 *   pnpm fauna:count [--json] [--hour 10,23] [--seed 963] [--sweep paths|grid] [--time]
 */
import {
  type Bundle,
  type WildSense,
  type WildWorld,
  hourOf,
  newState,
  staticSolid,
  step,
  wildKindOf,
  wildShown,
  wildStep,
  wildWorld,
} from '@game/kernel';

import { runCheck } from './check.js';

/** One art pixel to one device pixel, 64 art pixels a tile (STYLE 1b). */
export const TILE_PX = 64;
export const PHONE_PX = { w: 844, h: 390 } as const;
export const FULL_PX = { w: 1920, h: 1080 } as const;
/** The near ring: tiles beyond the window on every side. A hare notices at 8. */
export const RING = 8;

export type Group = 'ambient' | 'huntable' | 'hostile';
export const GROUPS: readonly Group[] = ['ambient', 'huntable', 'hostile'];

export interface Window {
  id: 'phone' | 'phone+ring' | 'full' | 'full+ring';
  /** half sizes in tiles: a tile is in when |dx| <= hw and |dy| <= hh */
  hw: number;
  hh: number;
}

const half = (px: number) => Math.floor(px / TILE_PX / 2);
export const WINDOWS: readonly Window[] = [
  { id: 'phone', hw: half(PHONE_PX.w), hh: half(PHONE_PX.h) },
  { id: 'phone+ring', hw: half(PHONE_PX.w) + RING, hh: half(PHONE_PX.h) + RING },
  { id: 'full', hw: half(FULL_PX.w), hh: half(FULL_PX.h) },
  { id: 'full+ring', hw: half(FULL_PX.w) + RING, hh: half(FULL_PX.h) + RING },
];

export interface Stat {
  mean: number;
  min: number;
  max: number;
  /** share of the samples with this group at or above the target floor, in percent */
  samples: number;
}

export interface Count {
  hour: number;
  samples: number;
  /** per window, per group (and 'all'): mean, min, max count over the walk */
  windows: Record<Window['id'], Record<Group | 'all', Stat>>;
  /** the animals inside the wake ring and not taken, against `wild.awake_max`: the most and the share of samples over the cap */
  wake: { max: number; mean: number; awakeMax: number; overCapPct: number };
  /**
   * Animals that stand in the window and would be drawn, by their hour, but are not stepped because `awake_max` nearer
   * animals took the places: the mean over the walk, for the full frame and for the phone with its ring. Zero means the cap
   * does not bind inside what the player sees.
   */
  /** the wild step's time per call, one tile of the walk (190 ms of play, 1 or 2 pulses), in milliseconds: the charter's frame ceiling is 50 ms (VALLEY_CHARTER B3) */
  step: { medianMs: number; p99Ms: number; maxMs: number; pulses: number };
  cut: { phone: number; full: number; 'phone+ring': number; 'full+ring': number };
  /** the animals on the map by kind */
  spots: Record<string, number>;
}

const STILL: WildSense = { face: [0, 1], gait: 'still', asleep: false };

const groupOf = (b: Bundle, kind: string): Group => {
  const hunt = b.map.creatures?.kinds[kind]?.hunt;
  return hunt === undefined ? 'ambient' : hunt.danger > 0 ? 'hostile' : 'huntable';
};

/** Every tile along the map's paths and rounds, in order, one polyline after another. */
export function walkOf(b: Bundle): [number, number][][] {
  const lines: [number, number][][] = [];
  const plan = b.map.plan;
  for (const p of [...(plan?.paths ?? []), ...(plan?.routes ?? [])]) {
    const out: [number, number][] = [];
    const via = p.via as [number, number][];
    for (let i = 0; i < via.length; i++) {
      const [x1, y1] = via[i]!;
      if (i === 0) { out.push([x1, y1]); continue; }
      let [x, y] = via[i - 1]!;
      while (x !== x1 || y !== y1) {
        if (x !== x1) x += Math.sign(x1 - x);
        else y += Math.sign(y1 - y);
        out.push([x, y]);
      }
    }
    lines.push(out);
  }
  return lines;
}

/** The game ms at the start of the given hour of the first valley day after a day has passed. */
function msAtHour(b: Bundle, hour: number): number {
  const day = b.params.day_length_ms;
  for (let t = day; t < 2 * day; t += 1000) if (hourOf(b, t) === hour) return t;
  throw new Error(`no ms at hour ${hour}`);
}

/** A sweep of the whole walkable valley instead: every fourth row, left to right then right to left, over the open ground. */
export function gridOf(b: Bundle): [number, number][][] {
  const solid = staticSolid(b.map);
  const lines: [number, number][][] = [];
  for (let y = 2, flip = false; y < b.map.height; y += 4, flip = !flip) {
    const row: [number, number][] = [];
    for (let x = 0; x < b.map.width; x++) if (solid[y * b.map.width + x] === 0) row.push([x, y]);
    lines.push(flip ? row.reverse() : row);
  }
  return lines.filter((l) => l.length > 0);
}

export function countFauna(b: Bundle, hour: number, seed = 963, sweep: 'paths' | 'grid' = 'paths', sky: { rain?: number; crowns?: readonly number[] } = {}): Count {
  const state = (() => {
    const r = step(b, newState(b, seed), { t: 'start', race: 'core/human', name: 'Count' }, 0);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  })();
  const world: WildWorld = wildWorld(b, undefined, undefined, sky.crowns);
  const spots = b.map.creatures?.spots ?? [];
  const w = b.params.wild;
  const walkMs = b.params.walk_step_ms;
  const warm = 2400;
  let ms = msAtHour(b, hour);

  type Acc = { sum: number; min: number; max: number; n: number };
  const acc = new Map<string, Acc>();
  const bump = (key: string, v: number) => {
    const a = acc.get(key) ?? { sum: 0, min: Number.POSITIVE_INFINITY, max: 0, n: 0 };
    a.sum += v; a.min = Math.min(a.min, v); a.max = Math.max(a.max, v); a.n += 1;
    acc.set(key, a);
  };
  const times: number[] = [];
  let samples = 0;
  let wakeSum = 0;
  let wakeMax = 0;
  let over = 0;
  const cutSum: Record<Window['id'], number> = { phone: 0, 'phone+ring': 0, full: 0, 'full+ring': 0 };
  const inHours = (kind: string, h: number) => {
    const hrs = b.map.creatures!.kinds[kind]?.hours;
    return !hrs || (hrs[0] < hrs[1] ? h >= hrs[0] && h < hrs[1] : h >= hrs[0] || h < hrs[1]);
  };

  for (const line of sweep === 'grid' ? gridOf(b) : walkOf(b)) {
    state.player.at = [line[0]![0], line[0]![1]];
    // a few seconds beside the first tile, so the animals that woke here have thought once
    wildStep(b, world, state, { ...STILL, rain: sky.rain ?? 0 }, ms + warm);
    ms += warm;
    for (const tile of line) {
      state.player.at = [tile[0], tile[1]];
      ms += walkMs;
      // the pulses of this tile of the walk, timed as one call
      const t0 = performance.now();
      wildStep(b, world, state, { face: [1, 0], gait: 'walk', asleep: false, rain: sky.rain ?? 0 }, ms);
      times.push(performance.now() - t0);
      samples += 1;
      const count: Record<string, number> = {};
      let inWake = 0;
      for (const a of world.animals) {
        const s = spots[a.spot]!;
        const dx0 = s.x - tile[0];
        const dy0 = s.y - tile[1];
        if (dx0 * dx0 + dy0 * dy0 <= w.wake_tiles * w.wake_tiles) inWake += 1;
        if (!a.stepped && dx0 * dx0 + dy0 * dy0 <= w.wake_tiles * w.wake_tiles && inHours(a.kind, hourOf(b, ms))) {
          for (const win of WINDOWS) if (Math.abs(s.x - tile[0]) <= win.hw && Math.abs(s.y - tile[1]) <= win.hh) cutSum[win.id] += 1;
        }
        if (!wildShown(a)) continue;
        const dx = Math.abs(a.c.at[0] - tile[0]);
        const dy = Math.abs(a.c.at[1] - tile[1]);
        const g = groupOf(b, a.kind);
        for (const win of WINDOWS) {
          if (dx <= win.hw && dy <= win.hh) {
            count[`${win.id}|${g}`] = (count[`${win.id}|${g}`] ?? 0) + 1;
            count[`${win.id}|all`] = (count[`${win.id}|all`] ?? 0) + 1;
          }
        }
      }
      for (const win of WINDOWS) for (const g of [...GROUPS, 'all'] as const) bump(`${win.id}|${g}`, count[`${win.id}|${g}`] ?? 0);
      wakeSum += inWake;
      wakeMax = Math.max(wakeMax, inWake);
      if (inWake > w.awake_max) over += 1;
    }
  }

  const windows = {} as Count['windows'];
  for (const win of WINDOWS) {
    const row = {} as Count['windows'][Window['id']];
    for (const g of [...GROUPS, 'all'] as const) {
      const a = acc.get(`${win.id}|${g}`)!;
      row[g] = { mean: Math.round((a.sum * 100) / a.n) / 100, min: a.min, max: a.max, samples: a.n };
    }
    windows[win.id] = row;
  }
  const bySpot: Record<string, number> = {};
  for (const s of spots) if (wildKindOf(b, s.kind)) bySpot[s.kind] = (bySpot[s.kind] ?? 0) + 1;
  return {
    hour,
    samples,
    windows,
    wake: { max: wakeMax, mean: Math.round((wakeSum * 100) / samples) / 100, awakeMax: w.awake_max, overCapPct: Math.round((over * 1000) / samples) / 10 },
    step: (() => {
      const sorted = [...times].sort((x, y) => x - y);
      const at = (q: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]! * 1000) / 1000;
      return { medianMs: at(0.5), p99Ms: at(0.99), maxMs: at(1), pulses: sorted.length };
    })(),
    cut: Object.fromEntries(WINDOWS.map((win) => [win.id, Math.round((cutSum[win.id] * 100) / samples) / 100])) as Count['cut'],
    spots: bySpot,
  };
}

export function formatCount(c: Count): string {
  const lines = [`hour ${c.hour}:00, ${c.samples} tiles walked, spots ${JSON.stringify(c.spots)}`];
  lines.push('window        ambient       huntable      hostile       all   (mean, min-max)');
  for (const win of WINDOWS) {
    const row = c.windows[win.id];
    const cell = (g: Group | 'all') => `${row[g].mean.toFixed(2)} ${row[g].min}-${row[g].max}`.padEnd(13);
    lines.push(`${`${win.id} ${2 * win.hw + 1}x${2 * win.hh + 1}`.padEnd(13)} ${cell('ambient')} ${cell('huntable')} ${cell('hostile')} ${cell('all')}`);
  }
  lines.push(`wake ring: animals in range mean ${c.wake.mean}, max ${c.wake.max}, awake_max ${c.wake.awakeMax}, over the cap on ${c.wake.overCapPct}% of tiles`);
  lines.push(`wild step per call (one tile of the walk, 1 to 2 pulses): median ${c.step.medianMs} ms, p99 ${c.step.p99Ms} ms, worst ${c.step.maxMs} ms over ${c.step.pulses} calls (awake_max ${c.wake.awakeMax})`);
  lines.push(`cut by awake_max (animals in the window, awake by their hour, not stepped), mean: phone ${c.cut.phone}, phone+ring ${c.cut['phone+ring']}, full ${c.cut.full}, full+ring ${c.cut['full+ring']}`);
  return lines.join('\n');
}

function main(): void {
  const args = process.argv.slice(2);
  const arg = (name: string, d: string) => (args.includes(name) ? args[args.indexOf(name) + 1]! : d);
  const hours = arg('--hour', '10,23').split(',').map(Number);
  const seed = Number(arg('--seed', '963'));
  const bundle = runCheck().assembled.bundle;
  if (!bundle) throw new Error('Content did not assemble into a bundle.');
  if (args.includes('--time')) {
    // the wild step's cost at each awake_max, JIT warmed by a first pass: 24, 32, 44 twice, and the second round is the answer
    const w = bundle.params.wild;
    const was = w.awake_max;
    for (const n of [24, 32, 44, 24, 32, 44]) {
      w.awake_max = n;
      console.log(formatCount(countFauna(bundle, hours[0]!, seed)).split('\n').filter((l) => l.startsWith('wild step') || l.startsWith('cut')).join('\n'));
    }
    w.awake_max = was;
    return;
  }
  const sweep = arg('--sweep', 'paths') === 'grid' ? 'grid' : 'paths';
  const out = hours.map((h) => countFauna(bundle, h, seed, sweep));
  console.log(args.includes('--json') ? JSON.stringify(out, null, 2) : out.map(formatCount).join('\n\n'));
}

if (process.argv[1]?.endsWith('fauna-count.ts')) main();
