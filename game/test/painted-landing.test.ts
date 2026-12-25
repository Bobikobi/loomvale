/**
 * Nothing but her own walk decides which side of a drawn foot line she stands on (DECISIONS 2026-12-23). The kernel knows tiles, never the lines, and whatever sets her down
 * without a walk sets her on the middle of a tile: a hop's landing, and a tile the session hands back after a dropped line. So the jump key refuses a tile whose middle lies
 * in a block, and a tile handed back is left for the nearest clear one (`World.stepOutOfBlocks`, the step a save takes). A knock-back and a dodge are the kernel's
 * (`fight.ts`), and today they move nobody: the valley fight runs on a copy of her state whose tile is taken from the game every pulse (`fight-on.ts`, `mirror`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type Tile, flightRule, gaitStepMs, isGap, makeWalkable, newState, step } from '@game/kernel';
import { type FlightGround, planFlight } from '../src/flight';
import { type BlocksFile, blockFeet, closedRings, insidePolygon } from '../src/painted-blocks';
import type { Facing, GameSession } from '../src/session-surface';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, type Disc, type Open, boxFree, canEnter, jumpTarget, nearestClearTile, stepOutTile, trunkDiscsOf } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

const HERE = dirname(fileURLToPath(import.meta.url));
const blocks = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const scene = JSON.parse(readFileSync(join(HERE, '..', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as { feet: [number, number, number][] };
const O = 1; // the painted valley's map is the content's own, one ring round the scene: scene px (x, y) is world art px (x + 64, y + 64)
const closed = blocks.lines.filter((l) => l.closed);
const rings = closedRings(blocks);
const lineFeet = trunkDiscsOf(blockFeet(blocks), O, O);
const land: Disc[] = trunkDiscsOf([...scene.feet, ...blockFeet(blocks)], O, O);
const mid = (t: number): number => t * ART_PX + ART_PX / 2;
/** her drawn feet, in scene px, for a body point in the world's art px */
const feetOf = (bx: number, by: number): [number, number] => [bx - O * ART_PX, by + FOOT_DRAWN - O * ART_PX];
/** painted.ts `inBlock`: a body point whose drawn feet stand inside a closed line, or whose foot lies over a line's own feet */
const inBlock = (bx: number, by: number): boolean =>
  rings.some((ring) => insidePolygon(...feetOf(bx, by), ring)) || lineFeet.some((d) => Math.hypot(bx - d.x, by - d.y) < d.r + FOOT_RADIUS);
/** what the scene hands the jump key: the middle of a tile is in a block */
const shut = (x: number, y: number): boolean => inBlock(mid(x), mid(y));
/** the closed line a tile's middle lies inside, by its id */
const ringOf = (x: number, y: number): string | undefined => closed[rings.findIndex((ring) => insidePolygon(...feetOf(mid(x), mid(y)), ring))]?.id;

const FACING: readonly (readonly [Facing, number, number])[] = [['right', 1, 0], ['left', -1, 0], ['down', 0, 1], ['up', 0, -1]];
/** The seven tiles the map lets her stand on whose middle lies inside a closed line, with the line (23.12; the house's and the river's 24.12, the stone ring's two 25.12). */
const INSIDE: readonly (readonly [x: number, y: number, line: string])[] = [
  // the bridge's south tile: its middle is in the drawn river since the water has an edge (24.12)
  [8, 7, 'water-1'],
  [14, 3, 'house-85'],
  [15, 27, 'rock-603'],
  [22, 10, 'ruin-ring-pocket'],
  [22, 11, 'ruin-ring'],
  [25, 8, 'ruin-alcove'],
  [31, 13, 'scarecrow-ring'],
];

let base: Bundle;
let state: State;
let walkable: ReturnType<typeof makeWalkable>;
let stands: (x: number, y: number) => boolean;
let open: Open;
/** every tile the map lets her stand on whose middle is in a block */
let blocked: Tile[];
beforeAll(() => {
  base = loadBundle();
  const r = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  state = r.state;
  walkable = makeWalkable(base);
  stands = (x, y) => walkable(x, y, state.player);
  open = (x, y) => stands(x, y);
  blocked = [];
  for (let y = 0; y < base.map.height; y++) for (let x = 0; x < base.map.width; x++) if (stands(x, y) && shut(x, y)) blocked.push([x, y]);
});

/** What the key asks with the player on `at` facing `facing`: as `develop` asked it, and with the scene's test of the landing. */
const aim = (at: Tile, facing: Facing, landing?: (x: number, y: number) => boolean): Tile | undefined => {
  const s: Pick<GameSession, 'pos' | 'tick' | 'state' | 'facing'> = { pos: [at[0], at[1]], tick: 0, state, facing };
  return jumpTarget(base, walkable, new Map(), s, landing);
};
/** Every hop that lands on `to`: from a tile she can stand on, one tile away or two (the rule itself says whether the tile between is a gap). */
const hopsTo = (to: Tile): { from: Tile; facing: Facing }[] =>
  FACING.flatMap(([facing, dx, dy]) => [1, 2].map((len): { from: Tile; facing: Facing } => ({ from: [to[0] - dx * len, to[1] - dy * len], facing })))
    .filter(({ from, facing }) => stands(from[0], from[1]) && aim(from, facing)?.join() === to.join());

describe('a hop never sets her down in a drawn foot line', () => {
  test('the tiles she can stand on whose middle lies inside a closed line are these seven', () => {
    const inside = blocked.flatMap(([x, y]) => { const line = ringOf(x, y); return line === undefined ? [] : [[x, y, line] as const]; });
    expect(inside.sort((a, b) => a[0] - b[0])).toEqual(INSIDE);
    // the rest lie on the feet of a fence, a wall or a heap: 32 tiles in all by the map's ground and props on 23.12
    expect(blocked.length).toBeGreaterThan(INSIDE.length);
  });

  test.each(INSIDE)('%i,%i, inside %s: the key aimed there, and now finds nothing to land on', (x, y) => {
    const hops = hopsTo([x, y]);
    // without the landing's test the key aims at the tile from a tile beside it: that hop set her down inside the line
    expect(hops.length).toBeGreaterThan(0);
    for (const { from, facing } of hops) expect(aim(from, facing, shut), `from ${from} facing ${facing}`).toBeUndefined();
  });

  test('no hop from any tile she can stand on aims at a tile whose middle is in a block', () => {
    let aimed = 0;
    for (const to of blocked) {
      for (const { from, facing } of hopsTo(to)) {
        aimed++;
        expect(aim(from, facing, shut), `from ${from} facing ${facing}`).toBeUndefined();
      }
    }
    // the hops the key took before the landing's test: the check is not empty
    expect(aimed).toBeGreaterThan(INSIDE.length);
  });

  test('a landing on clear ground beside a line is still hers, over the line or not', () => {
    let kept = 0;
    for (let y = 0; y < base.map.height; y++) for (let x = 0; x < base.map.width; x++) {
      if (!stands(x, y) || shut(x, y)) continue;
      for (const [facing] of FACING) {
        const to = aim([x, y], facing);
        if (!to || shut(to[0], to[1])) continue;
        kept++;
        expect(aim([x, y], facing, shut)).toEqual(to);
      }
    }
    expect(kept).toBeGreaterThan(100);
  });
});

describe('a jump on the run obeys the same map as a step', () => {
  test('from every clear tile, eight ways: she lands clear of every line and foot, in the way she ran, and no slower; and through no trunk but within a hop of it', () => {
    const feet = makeWalkable(base, true);
    const under = (x: number, y: number) => feet(x, y, state.player);
    const s = { pos: [0, 0] as [number, number], tick: 0, state };
    const walk: Open = (x, y, from) => canEnter(base, feet, new Map(), s, x, y, from, true);
    const ground: FlightGround = { rule: flightRule(base, under), air: (x, y) => under(x, y) || isGap(base, x, y), walk, land: (x, y) => stands(x, y), shut: inBlock, discs: land };
    const speed = ART_PX / gaitStepMs(base, state, 'run');
    const air = base.params.jump.air_ms;
    const diag = Math.SQRT1_2;
    let whole = 0;
    let made = 0;
    for (let y = 1; y < base.map.height - 1; y += 2) for (let x = 1; x < base.map.width - 1; x += 2) {
      const from = [mid(x) + 9, mid(y) - 5] as const;
      if (!stands(x, y) || !boxFree(from[0], from[1], walk, land) || inBlock(from[0], from[1])) continue;
      for (const way of [[1, 0], [0, 1], [-1, 0], [0, -1], [diag, diag], [-diag, diag], [diag, -diag], [-diag, -diag]] as const) {
        const f = planFlight(ground, from, way, speed, air);
        if (!f) continue;
        made++;
        const said = `${from} by ${way}`;
        expect(boxFree(f.to[0], f.to[1], walk, land) && !inBlock(f.to[0], f.to[1]), said).toBe(true);
        expect(f.tile, said).toEqual([Math.floor(f.to[0] / ART_PX), Math.floor(f.to[1] / ART_PX)]);
        const far = Math.hypot(f.to[0] - from[0], f.to[1] - from[1]);
        expect(far / f.ms, said).toBeGreaterThanOrEqual(speed - 1e-9);
        if (f.ms === air) whole++;
        const crossed = land.some((d) => {
          const t = Math.max(0, Math.min(far, (d.x - from[0]) * way[0] + (d.y - from[1]) * way[1]));
          return Math.hypot(from[0] + way[0] * t - d.x, from[1] + way[1] * t - d.y) < d.r + FOOT_RADIUS - 1e-3;
        });
        if (crossed) expect(far, `${said} over a line`).toBeLessThanOrEqual(ART_PX + 2 * FOOT_RADIUS + 1e-6);
      }
    }
    expect(made).toBeGreaterThan(1000);
    // measured 0.557 over the whole valley, its woods with it
    expect(whole / made).toBeGreaterThan(0.5);
  });
});

describe('every gap of the valley a running jump clears, at her run of today and at the trial\'s (`?run=1.5`)', () => {
  test('is cleared at both; how quick she goes over it, beside her run', () => {
    const feet = makeWalkable(base, true);
    const under = (x: number, y: number) => feet(x, y, state.player);
    const s = { pos: [0, 0] as [number, number], tick: 0, state };
    const walk: Open = (x, y, from) => canEnter(base, feet, new Map(), s, x, y, from, true);
    const rule = flightRule(base, under);
    const air = base.params.jump.air_ms;
    const walkMs = gaitStepMs(base, state, 'walk');
    const RUNS = { today: ART_PX / Math.floor((walkMs * 1000) / 2000), trial: ART_PX / Math.floor((walkMs * 1000) / 1500) };
    const only: string[] = [];
    const banks: string[] = [];
    const seen = { today: { gaps: 0, presses: 0, share: [] as number[] }, trial: { gaps: 0, presses: 0, share: [] as number[] } };
    for (let y = 1; y < base.map.height - 1; y++) for (let x = 1; x < base.map.width - 1; x++) {
      if (!stands(x, y)) continue;
      for (const [, dx, dy] of FACING) {
        // one tile of water and ground beyond it
        if (!isGap(base, x + dx, y + dy) || !stands(x + 2 * dx, y + 2 * dy) || !rule([x, y], [x + 2 * dx, y + 2 * dy]).ok) continue;
        const discs = land.filter((d) => Math.abs(d.x - mid(x)) < 5 * ART_PX && Math.abs(d.y - mid(y)) < 5 * ART_PX);
        const ground: FlightGround = { rule, air: (tx, ty) => under(tx, ty) || isGap(base, tx, ty), walk, land: (tx, ty) => stands(tx, ty), shut: inBlock, discs };
        const cleared = (speed: number): number[] => {
          const shares: number[] = [];
          for (let ox = 4; ox < ART_PX; ox += 8) for (let oy = 4; oy < ART_PX; oy += 8) {
            const from = [x * ART_PX + ox, y * ART_PX + oy] as const;
            if (!boxFree(from[0], from[1], walk, discs) || inBlock(from[0], from[1])) continue;
            const f = planFlight(ground, from, [dx, dy], speed, air);
            if (f && (f.tile[0] - x) * dx + (f.tile[1] - y) * dy >= 2) shares.push(Math.hypot(f.to[0] - from[0], f.to[1] - from[1]) / f.ms / speed);
          }
          return shares;
        };
        const got = { today: cleared(RUNS.today), trial: cleared(RUNS.trial) };
        for (const k of ['today', 'trial'] as const) if (got[k].length > 0) {
          seen[k].gaps++;
          seen[k].presses += got[k].length;
          seen[k].share.push(...got[k]);
        }
        banks.push(`${x},${y} by ${dx},${dy}: ${got.today.length} and ${got.trial.length}`);
        if (got.today.length > 0 && got.trial.length === 0) only.push(`${x},${y} by ${dx},${dy}`);
      }
    }
    // five streams, each from both banks, pressed from up to 64 places on the near tile: 353 presses cross today and 339 at the trial's run
    expect(banks).toEqual([]);
    expect({ only, today: seen.today.gaps, trial: seen.trial.gaps }).toEqual({ only: [], today: 10, trial: 10 });
    expect(seen.trial.presses).toBeGreaterThan(seen.today.presses * 0.9);
    // today her run alone carries her over; at the trial's the far bank is reached by going up to 1.26 of her run in the air (`OVER_WATER`)
    expect(Math.max(...seen.today.share)).toBeCloseTo(1, 6);
    expect(Math.max(...seen.trial.share)).toBeLessThan(1.27);
  });
});

describe('a tile the session hands back is left for the nearest clear one her own walk reaches', () => {
  /** the scene's walk rule for a body on `at` (`World.canWalk`): the kernel's tiles, and its height rule for a step between two of them */
  const walkRule = (at: Tile): Open => {
    const s = { pos: [at[0], at[1]] as [number, number], tick: 0, state };
    return (x, y, from) => canEnter(base, walkable, new Map(), s, x, y, from, true);
  };
  /** what a server answers to the step out from `at`: the kernel with its travel rule on (G56), no time passed since she was set there */
  const taken = (at: Tile, to: readonly [number, number]) =>
    step(base, { ...state, player: { ...state.player, at: [at[0], at[1]], movedAt: state.tick } }, { t: 'move', at: [to[0], to[1]] }, state.tick, { validateTravel: true });

  test.each(INSIDE)('%i,%i, inside %s: a clear tile within two steps, outside every line, and a server takes the step', (x, y) => {
    const to = stepOutTile([x, y], walkRule([x, y]), land, inBlock);
    expect(to).toBeDefined();
    const [cx, cy] = [mid(to![0]), mid(to![1])];
    expect(boxFree(cx, cy, open, land) && !inBlock(cx, cy), `${x},${y} -> ${to}`).toBe(true);
    expect(Math.abs(to![0] - x) + Math.abs(to![1] - y)).toBeLessThanOrEqual(2);
    expect(taken([x, y], to!).ok, `${x},${y} -> ${to}`).toBe(true);
  });

  test('and so is every tile whose middle is in a block', () => {
    for (const [x, y] of blocked) {
      const to = stepOutTile([x, y], walkRule([x, y]), land, inBlock);
      expect(to, `${x},${y}`).toBeDefined();
      expect(inBlock(mid(to![0]), mid(to![1])), `${x},${y} -> ${to}`).toBe(false);
      const answer = taken([x, y], to!);
      expect(answer.ok, `${x},${y} -> ${to}: ${answer.ok ? '' : answer.error}`).toBe(true);
    }
  });

  // the nearest clear tile by distance alone lies across a face between levels at two tiles: a server refuses that step, hands the tile back, and the step would be asked again
  test.each([
    [36, 9, [35, 9], [36, 8]],
    [38, 10, [37, 10], [38, 9]],
  ] as const)('%i,%i: the nearest clear tile is one a server refuses, and the step out takes the one her walk reaches', (x, y, nearest, reached) => {
    expect(nearestClearTile([x, y], open, land, inBlock, 2)).toEqual(nearest);
    expect(taken([x, y], nearest).ok).toBe(false);
    expect(stepOutTile([x, y], walkRule([x, y]), land, inBlock)).toEqual(reached);
  });
});
