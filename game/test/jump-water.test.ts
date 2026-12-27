/**
 * A jump clears the valley's streams with the water's drawn edge in the way (painted-blocks.ts, `flat`), at a walk, a run and from standing: the edge stops a sole on a walk and is
 * flown over in a jump over water, as the water is. Every stream one tile wide is tried from both banks, so there is a way back from each.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { flightRule, gaitStepMs, isGap, makeWalkable, newState, step } from '@game/kernel';
import { type FlightGround, hopLanding, planFlight } from '../src/flight';
import { type BlocksFile, blockFeet, closedRings, insidePolygon, landDiscs } from '../src/painted-blocks';
import type { Facing } from '../src/session-surface';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, type Disc, type Open, boxFree, canEnter, jumpTarget, segmentFree, trunkDiscsOf } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

const HERE = dirname(fileURLToPath(import.meta.url));
const blocks = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const scene = JSON.parse(readFileSync(join(HERE, '..', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as { feet: [number, number, number][] };
const O = 1; // one ring round the scene: scene px (x, y) is world art px (x + 64, y + 64)
/** the land's own list, as the scene has it: the water's edge is marked flat in it */
const land: Disc[] = landDiscs(O, O)(blocks, [scene, () => scene.feet]);
const lineFeet = trunkDiscsOf(blockFeet(blocks), O, O);
const rings = closedRings(blocks);
/** painted.ts `inBlock` */
const inBlock = (x: number, y: number): boolean =>
  rings.some((ring) => insidePolygon(x - O * ART_PX, y + FOOT_DRAWN - O * ART_PX, ring)) || lineFeet.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS);

const base = loadBundle();
const begun = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!begun.ok) throw new Error(begun.error);
const { state } = begun;
const feet = makeWalkable(base, true);
const tiles = makeWalkable(base);
const under = (x: number, y: number) => feet(x, y, state.player);
const stands = (x: number, y: number) => tiles(x, y, state.player);
const s = { pos: [0, 0] as [number, number], tick: 0, state };
const walk: Open = (x, y, from) => canEnter(base, feet, new Map(), s, x, y, from, true);
const rule = flightRule(base, under);
const air = base.params.jump.air_ms;
const PACES = { walk: ART_PX / gaitStepMs(base, state, 'walk'), run: ART_PX / gaitStepMs(base, state, 'run') };
/** how far she must be able to get from a landing on foot: two tiles */
const ROOM = 2 * ART_PX;
const mid = (t: number): number => (t + 0.5) * ART_PX;
const tileOf = (at: number): number => Math.floor(at / ART_PX);
/** the edge taken for a wall, as a flight took it before: the same feet with no mark */
const walled: Disc[] = land.map((d) => ({ ...d, flat: undefined }));

/** The feet of a list near a tile, each tile's picked once. */
const nearOf = (all: readonly Disc[]) => {
  const about = new Map<number, Disc[]>();
  return (x: number, y: number): Disc[] => {
    const key = tileOf(y) * 1000 + tileOf(x);
    let found = about.get(key);
    if (!found) about.set(key, (found = all.filter((d) => Math.abs(d.x - mid(tileOf(x))) < 5 * ART_PX && Math.abs(d.y - mid(tileOf(y))) < 5 * ART_PX)));
    return found;
  };
};
const near = nearOf(land);
const nearWalled = nearOf(walled);
const groundOf = (discs: readonly Disc[]): FlightGround => ({ rule, air: (tx, ty) => under(tx, ty) || isGap(base, tx, ty), walk, land: stands, shut: inBlock, discs });
const free = (x: number, y: number): boolean => stands(tileOf(x), tileOf(y)) && boxFree(x, y, walk, near(x, y)) && !inBlock(x, y);
/** Whether she can get `ROOM` away from a landing on foot, by any way round, in steps of 8 art px. */
const walksOn = (at: readonly [number, number]): boolean => {
  const seen = new Set([at.join()]);
  const open: (readonly [number, number])[] = [at];
  for (let p = open.pop(); p; p = open.pop()) {
    if (Math.hypot(p[0] - at[0], p[1] - at[1]) >= ROOM) return true;
    for (const [dx, dy] of [[8, 0], [-8, 0], [0, 8], [0, -8]] as const) {
      const next = [p[0] + dx, p[1] + dy] as const;
      if (seen.has(next.join()) || !segmentFree(p, next, walk, near(...p)) || inBlock(...next)) continue;
      seen.add(next.join());
      open.push(next);
    }
  }
  return false;
};

const FACING = [['right', 1, 0], ['left', -1, 0], ['down', 0, 1], ['up', 0, -1]] as const;
/** Where a jump from standing sets her down (world.ts `jump`). */
const hops = (x: number, y: number, [facing, dx, dy]: (typeof FACING)[number]): readonly [number, number] | undefined => {
  const to = jumpTarget(base, tiles, new Map(), { pos: [tileOf(x), tileOf(y)], tick: 0, state, facing });
  return to && hopLanding(groundOf(near(x, y)), [x, y], [dx, dy], to);
};
/** She is not shut in: she walks away, or a jump from where she stands takes her to ground she walks away from. */
const getsOut = (at: readonly [number, number]): boolean => walksOn(at) || FACING.some((way) => { const to = hops(at[0], at[1], way); return to !== undefined && walksOn(to); });

/** Every bank of a stream one tile wide: the tile she leaves from and the way over. */
const BANKS: readonly (readonly [x: number, y: number, facing: Facing, dx: number, dy: number])[] = Array.from({ length: base.map.height }, (_, y) => y).flatMap((y) => Array.from({ length: base.map.width }, (__, x) => x).flatMap((x) =>
  FACING
    .filter(([, dx, dy]) => stands(x, y) && isGap(base, x + dx, y + dy) && stands(x + 2 * dx, y + 2 * dy) && rule([x, y], [x + 2 * dx, y + 2 * dy]).ok)
    .map(([facing, dx, dy]) => [x, y, facing, dx, dy] as const)));

/** Of the 64 places of each bank's tile (8 art px apart) that are free to stand on, how many clear the stream: from standing, at a walk, at a run. No fewer may. */
const CLEAR: Record<string, readonly [stand: number, walk: number, run: number]> = {
  '7,4': [27, 26, 26], '7,6': [21, 21, 21], '9,11': [30, 30, 30], '11,11': [40, 28, 27], '2,17': [24, 24, 24],
  '2,19': [33, 33, 33], '11,21': [24, 18, 18], '10,22': [17, 9, 9], '12,22': [15, 15, 14], '11,23': [14, 13, 13],
};

test('there are five streams one tile wide, each with two banks', () => {
  expect(BANKS.length).toBe(10);
});

describe.each(['walk', 'run'] as const)('a jump from a %s', (gait) => {
  test.each(BANKS)('clears the stream from %i,%i to the %s, and she is not shut in where she lands', (x, y, _, dx, dy) => {
    const over = (at: (x: number, y: number) => Disc[]): (readonly [number, number])[] => {
      const found: (readonly [number, number])[] = [];
      for (let ox = 4; ox < ART_PX; ox += 8) for (let oy = 4; oy < ART_PX; oy += 8) {
        const from = [x * ART_PX + ox, y * ART_PX + oy] as const;
        if (!free(...from)) continue;
        const f = planFlight(groundOf(at(...from)), from, [dx, dy], PACES[gait], air);
        if (f && (f.tile[0] - x) * dx + (f.tile[1] - y) * dy >= 2) found.push(f.to);
      }
      return found;
    };
    const now = over(near);
    expect(now.length, `presses that clear it; with the edge a wall ${over(nearWalled).length}`).toBeGreaterThanOrEqual(CLEAR[`${x},${y}`]![gait === 'walk' ? 1 : 2]);
    expect(now.filter((to) => !getsOut(to))).toEqual([]);
  });
});

test.each(BANKS)('a jump from standing clears the stream from %i,%i to the %s, and she is not shut in where she lands', (x, y, facing, dx, dy) => {
  let tried = 0;
  const now: (readonly [number, number])[] = [];
  for (let ox = 4; ox < ART_PX; ox += 8) for (let oy = 4; oy < ART_PX; oy += 8) {
    const from = [x * ART_PX + ox, y * ART_PX + oy] as const;
    if (!free(...from)) continue;
    tried++;
    const to = hops(...from, [facing, dx, dy] as (typeof FACING)[number]);
    if (to && (tileOf(to[0]) - x) * dx + (tileOf(to[1]) - y) * dy >= 2) now.push(to);
  }
  const said = `${now.length} of ${tried} places clear it; the far tile's middle is ${inBlock(mid(x + 2 * dx), mid(y + 2 * dy)) ? 'drawn on' : 'clear'}`;
  expect(now.length, said).toBeGreaterThanOrEqual(CLEAR[`${x},${y}`]![0]);
  expect(now.filter((to) => inBlock(...to) || !getsOut(to)), said).toEqual([]);
});

test('over the whole valley, eight ways at both paces: what the edge no longer stops lands clear of the water and of every line, crosses no fence, wall, post or trunk, and never shuts her in', () => {
  const diag = Math.SQRT1_2;
  let presses = 0;
  const changed: string[] = [];
  const wet: string[] = [];
  const through: string[] = [];
  const stuck: string[] = [];
  for (let y = ART_PX + 8; y < (base.map.height - 1) * ART_PX; y += 16) for (let x = ART_PX + 8; x < (base.map.width - 1) * ART_PX; x += 16) {
    if (!free(x, y)) continue;
    const by = near(x, y);
    // with no water's edge about, nothing can have changed
    if (!by.some((d) => d.flat)) continue;
    for (const gait of ['walk', 'run'] as const) for (const way of [[1, 0], [0, 1], [-1, 0], [0, -1], [diag, diag], [-diag, diag], [diag, -diag], [-diag, -diag]] as const) {
      presses++;
      const now = planFlight(groundOf(by), [x, y], way, PACES[gait], air);
      const was = planFlight(groundOf(nearWalled(x, y)), [x, y], way, PACES[gait], air);
      if (now?.to.join() === was?.to.join()) continue;
      const said = `${x},${y} ${gait} by ${way.map((v) => v.toFixed(1)).join()}: ${was?.to.map(Math.round).join() ?? 'nowhere'} -> ${now?.to.map(Math.round).join() ?? 'nowhere'}`;
      changed.push(said);
      if (!now) continue;
      if (!free(...now.to)) wet.push(said);
      if (!getsOut(now.to)) stuck.push(said);
      const far = Math.hypot(now.to[0] - x, now.to[1] - y);
      const met = by.some((d) => {
        if (d.flat || d.lean !== undefined) return false;
        const t = Math.max(0, Math.min(far, (d.x - x) * way[0] + (d.y - y) * way[1]));
        return Math.hypot(x + way[0] * t - d.x, y + way[1] * t - d.y) < d.r + FOOT_RADIUS - 1e-3;
      });
      if (met) through.push(said);
    }
  }
  const told = `${changed.length} of ${presses} presses near the water changed\n${changed.join('\n')}`;
  expect({ wet, through, stuck }, told).toEqual({ wet: [], through: [], stuck: [] });
  expect(changed.length).toBeGreaterThan(0);
}, 120_000);

test('a jump from standing by the side of her tile crosses a stream whose far middle is drawn on: her body touches two tiles of the water', () => {
  const water = (_: number, y: number): boolean => y === 1;
  const ground = { air: () => true, walk: (x: number, y: number) => !water(x, y), shut: (_: number, y: number) => y > 150, discs: [] };
  for (const x of [68, 96, 124]) expect(hopLanding(ground, [x, 20], [0, 1], [1, 2])).toEqual([x, 148]);
  // a wall in that row is no water
  expect(hopLanding({ ...ground, air: (_: number, y: number) => y !== 1 }, [96, 20], [0, 1], [1, 2])).toBeUndefined();
});

test('the run trial (`?run=1.5`): her slower run clears every bank too, and how much quicker than her run she goes over the water', () => {
  const walkMs = gaitStepMs(base, state, 'walk');
  const RUNS = { today: PACES.run, trial: ART_PX / Math.floor((walkMs * 1000) / 1500) };
  const told = Object.entries(RUNS).map(([name, speed]) => {
    const shares: number[] = [];
    const banks = new Set<string>();
    /** the banks a jump clears at no more than her own run */
    const unaided = new Set<string>();
    for (const [x, y, , dx, dy] of BANKS) for (let ox = 4; ox < ART_PX; ox += 8) for (let oy = 4; oy < ART_PX; oy += 8) {
      const from = [x * ART_PX + ox, y * ART_PX + oy] as const;
      if (!free(...from)) continue;
      const f = planFlight(groundOf(near(...from)), from, [dx, dy], speed, air);
      if (!f || (f.tile[0] - x) * dx + (f.tile[1] - y) * dy < 2) continue;
      const share = Math.hypot(f.to[0] - from[0], f.to[1] - from[1]) / f.ms / speed;
      shares.push(share);
      banks.add(`${x},${y}`);
      if (share < 1.001) unaided.add(`${x},${y}`);
    }
    return { name, banks: banks.size, unaided: unaided.size, presses: shares.length, quicker: shares.filter((v) => v > 1.1).length, most: Number(Math.max(...shares).toFixed(2)) };
  });
  // the far bank is reached in the same 400 ms by going quicker in the air: at the trial's run two presses of three do, and three banks cannot be crossed without it
  expect(told).toEqual([
    { name: 'today', banks: 10, unaided: 10, presses: 215, quicker: 1, most: 1.11 },
    { name: 'trial', banks: 10, unaided: 7, presses: 217, quicker: 140, most: 1.49 },
  ]);
});
