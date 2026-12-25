/**
 * Nothing but her own walk decides which side of a drawn foot line she stands on (DECISIONS 2026-12-23). The kernel knows tiles, never the lines, and whatever sets her down
 * without a walk is held to the lines: a hop comes down on free ground of the tile it aims at (`hopLanding`), its middle asked only when her own line has none, and a tile handed back is left for the nearest clear one (`World.stepOutOfBlocks`, the step a save takes). A knock-back and a dodge are the kernel's
 * (`fight.ts`), and today they move nobody: the valley fight runs on a copy of her state whose tile is taken from the game every pulse (`fight-on.ts`, `mirror`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type Tile, flightRule, gaitStepMs, isGap, makeWalkable, newState, step } from '@game/kernel';
import { type FlightGround, hopLanding, planFlight } from '../src/flight';
import { footOf, kitFeetOf } from '../src/kit-feet';
import { type BlocksFile, blockFeet, closedRings, insidePolygon, landDiscs } from '../src/painted-blocks';
import type { Facing, GameSession } from '../src/session-surface';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, type Disc, type Open, boxFree, canEnter, jumpTarget, nearestClearTile, segmentFree, stepOutTile, trunkDiscsOf } from '../src/walking';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';

const HERE = dirname(fileURLToPath(import.meta.url));
const blocks = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const scene = JSON.parse(readFileSync(join(HERE, '..', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as { feet: [number, number, number][] };
const O = 1; // the painted valley's map is the content's own, one ring round the scene: scene px (x, y) is world art px (x + 64, y + 64)
const closed = blocks.lines.filter((l) => l.closed);
const rings = closedRings(blocks);
const lineFeet = trunkDiscsOf(blockFeet(blocks), O, O);
/** the map's props the painted land gives a foot although their tile is open (the arch's two posts) */
const postFeet = (): readonly Disc[] => {
  const whole = loadBundle();
  const footed = (JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.rests.json'), 'utf8')) as { feet: string[] }).feet;
  const props = whole.map.props.filter((p) => p.id !== undefined && footed.includes(p.id));
  if (props.length !== footed.length) throw new Error('a footed prop is not on the map');
  const begun = step(whole, newState(whole, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!begun.ok) throw new Error(begun.error);
  const read = (ref: string) => {
    const info = whole.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const frame = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
    return footOf(frame, info.w, info.h, 4 / info.density);
  };
  return kitFeetOf({ ...whole, instances: {}, camps: {}, map: { ...whole.map, props } }, read, {}, footed)({ state: begun.state, tick: 0 });
};
const posts = postFeet();
const land: Disc[] = [...landDiscs(O, O)(blocks, [scene, () => scene.feet]), ...posts];
const mid = (t: number): number => t * ART_PX + ART_PX / 2;
/** The feet of a list within a jump of a body point: each tile's are picked once. */
const nearOf = (all: readonly Disc[]) => {
  const about = new Map<number, Disc[]>();
  return (x: number, y: number): Disc[] => {
    const [tx, ty] = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
    const key = ty * 1000 + tx;
    let found = about.get(key);
    if (!found) about.set(key, (found = all.filter((d) => Math.abs(d.x - mid(tx)) < 4 * ART_PX && Math.abs(d.y - mid(ty)) < 4 * ART_PX)));
    return found;
  };
};
const near = nearOf(land);
const lineNear = nearOf(lineFeet);
/** her drawn feet, in scene px, for a body point in the world's art px */
const feetOf = (bx: number, by: number): [number, number] => [bx - O * ART_PX, by + FOOT_DRAWN - O * ART_PX];
/** painted.ts `inBlock`: a body point whose drawn feet stand inside a closed line, or whose foot lies over a line's own feet */
const inBlock = (bx: number, by: number): boolean =>
  rings.some((ring) => insidePolygon(...feetOf(bx, by), ring)) || lineNear(bx, by).some((d) => Math.hypot(bx - d.x, by - d.y) < d.r + FOOT_RADIUS);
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

/** The tile the key aims at with the player on `at` facing `facing`. */
const aim = (at: Tile, facing: Facing): Tile | undefined => {
  const s: Pick<GameSession, 'pos' | 'tick' | 'state' | 'facing'> = { pos: [at[0], at[1]], tick: 0, state, facing };
  return jumpTarget(base, walkable, new Map(), s);
};
/** The walk's own rule of a step, as the scene lands her by it. */
const walkRule = (): Open => {
  const feet = makeWalkable(base, true);
  const s = { pos: [0, 0] as [number, number], tick: 0, state };
  return (x, y, from) => canEnter(base, feet, new Map(), s, x, y, from, true);
};
const tileOf = (x: number, y: number): Tile => [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
/** Where a jump from standing sets her body down (world.ts `jump`): `hopLanding` on the painted valley's lines and trunks. */
const lands = (walk: Open, x: number, y: number, [facing, dx, dy]: (typeof FACING)[number]): readonly [number, number] | undefined => {
  const to = aim(tileOf(x, y), facing);
  if (!to) return undefined;
  return hopLanding({ air: (tx, ty) => stands(tx, ty) || isGap(base, tx, ty), walk, shut: inBlock, discs: near(x, y) }, [x, y], [dx, dy], to);
};

describe('a jump from standing comes down on free ground', () => {
  test('the tiles she can stand on whose middle lies inside a closed line are these seven', () => {
    const inside = blocked.flatMap(([x, y]) => { const line = ringOf(x, y); return line === undefined ? [] : [[x, y, line] as const]; });
    expect(inside.sort((a, b) => a[0] - b[0])).toEqual(INSIDE);
    // the rest lie on the feet of a fence, a wall or a heap: 32 tiles in all by the map's ground and props on 23.12
    expect(blocked.length).toBeGreaterThan(INSIDE.length);
  });

  // the first row was 1310,712 into tile 21,11: that ground is the strip `ruin-post-nook` shuts now (#2078), and 32,13 is as narrow (landings on 7 rows of 2 px, there 8)
  // the places the walk's lane and the play lead met it: the middle of the tile ahead lies on a wall's, a ring's, a log's or a heap's drawn feet
  test.each([
    [2016, 888, 'right', 32, 13],
    [1696, 608, 'up', 26, 8],
    [1376, 800, 'up', 21, 11],
    [992, 800, 'down', 15, 13],
    [1504, 736, 'down', 23, 12],
  ] as const)('from %i,%i facing %s she lands on %i,%i, straight ahead', (x, y, facing, tx, ty) => {
    const way = FACING.find(([f]) => f === facing)!;
    expect(shut(tx, ty), 'its middle is on a line').toBe(true);
    const to = lands(walkRule(), x, y, way)!;
    expect(to, 'she is not refused').toBeDefined();
    expect(tileOf(...to)).toEqual([tx, ty]);
    expect(way[1] ? to[1] - y : to[0] - x, 'on her own line').toBe(0);
  });

  test('from every free place, four ways: never into a line, never to ground cut off that the hop to the middle did not reach, and free ground ahead is refused only past something drawn', () => {
    const walk = walkRule();
    const free = (x: number, y: number) => boxFree(x, y, walk, near(x, y)) && !inBlock(x, y);
    // the ground her walk joins together, in points 8 art px apart: two places in one piece can be walked between
    const GRID = 8;
    const wide = (base.map.width * ART_PX) / GRID;
    const high = (base.map.height * ART_PX) / GRID;
    const piece = new Int32Array(wide * high).fill(-1);
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) if (free(i * GRID, j * GRID)) piece[j * wide + i] = 0;
    let pieces = 0;
    for (let seed = 0; seed < piece.length; seed++) {
      if (piece[seed] !== 0) continue;
      const queue = [seed];
      piece[seed] = ++pieces;
      while (queue.length) {
        const k = queue.pop()!;
        for (const next of [k - 1, k + 1, k - wide, k + wide]) if (piece[next] === 0) { piece[next] = pieces; queue.push(next); }
      }
    }
    /** the pieces a body at this place can step into */
    const piecesAt = (x: number, y: number): Set<number> => {
      const found = new Set<number>();
      for (const i of [Math.floor(x / GRID), Math.ceil(x / GRID)]) for (const j of [Math.floor(y / GRID), Math.ceil(y / GRID)]) if (piece[j * wide + i]! > 0) found.add(piece[j * wide + i]!);
      return found;
    };
    const joined = (a: readonly [number, number], b: readonly [number, number]): boolean => {
      const have = piecesAt(...a);
      return [...piecesAt(...b)].some((p) => have.has(p));
    };
    /** over water there is no walk between the banks: the jump back from the landing is the way home */
    const hopsBack = (at: readonly [number, number], to: readonly [number, number], [facing, dx, dy]: (typeof FACING)[number]): boolean => {
      if (Math.abs(tileOf(...to)[0] - tileOf(...at)[0]) + Math.abs(tileOf(...to)[1] - tileOf(...at)[1]) < 2) return false;
      const home = lands(walk, to[0], to[1], FACING.find(([f, x, y]) => f !== facing && x === -dx + 0 && y === -dy + 0)!);
      return home !== undefined && joined(at, home);
    };
    let places = 0;
    let refusedBefore = 0;
    const from = new Set<string>();
    const refused: string[] = [];
    const into: string[] = [];
    const cutOff: string[] = [];
    for (let y = ART_PX + 8; y < (base.map.height - 1) * ART_PX; y += 16) for (let x = ART_PX + 8; x < (base.map.width - 1) * ART_PX; x += 16) {
      const at = tileOf(x, y);
      if (!stands(at[0], at[1]) || !free(x, y)) continue;
      places++;
      for (const way of FACING) {
        const to = lands(walk, x, y, way);
        const aimed = aim(at, way[0]);
        const before = aimed && !shut(aimed[0], aimed[1]) ? ([mid(aimed[0]), mid(aimed[1])] as const) : undefined;
        const press = `${x},${y} ${way[0]}`;
        if (to && inBlock(to[0], to[1])) into.push(press);
        // a landing of today's, the middle, is no new one; any other lies a free walk ahead, or a walk from the middle she was set on before: not cut off, not over a wall or a post; over water, the jump back takes her home
        const same = to && before && to[0] === before[0] && to[1] === before[1];
        if (to && !same && !segmentFree([x, y], to, walk, near(x, y)) && !(before && (segmentFree(to, before, walk, near(x, y)) || joined(before, to))) && !hopsBack([x, y], to, way)) cutOff.push(`${press} -> ${to.join()}`);
        const ahead = [x + way[1] * ART_PX, y + way[2] * ART_PX] as const;
        if (!stands(...tileOf(...ahead)) || !free(...ahead)) continue;
        if (!before) { refusedBefore++; from.add(`${x},${y}`); }
        if (!to) refused.push(press);
      }
    }
    expect(into).toEqual([]);
    expect(cutOff).toEqual([]);
    // the case is still there to be judged: 925 presses from 833 of 10149 places on 25.12
    expect(places).toBeGreaterThan(9000);
    expect(from.size).toBeGreaterThan(750);
    expect(refusedBefore).toBeGreaterThan(800);
    // what is left lies past something drawn, on a tile whose middle is drawn on too: 217 on 25.12, 86 of them because the free ground lies nearer than half a hop
    console.log(`refused ${refused.length}: ${JSON.stringify(refused)}`);
    expect(refused.length).toBeLessThanOrEqual(217);
  }, 120_000);

  describe('on bare ground with one thing on it', () => {
    const flat: Open = () => true;
    const foot = (x: number, y: number, r: number, lean?: number): Disc => ({ x, y, r, ...(lean === undefined ? {} : { lean }) });
    const from = [90, 96] as const;

    test('the far half of the hop shut: no twitch of a few px, the clear middle takes her, and with that drawn on she is refused', () => {
      // she stands 3 px short of the tile's edge; only its first 20 px are free
      const near = [125, 96] as const;
      const past = (x: number) => x > 148;
      expect(hopLanding({ air: () => true, walk: flat, shut: past, discs: [] }, near, [1, 0], [2, 1])).toBeUndefined();
      const but = (x: number, y: number) => past(x) && !(x === 160 && y === 96);
      expect(hopLanding({ air: () => true, walk: flat, shut: but, discs: [] }, near, [1, 0], [2, 1])).toEqual([160, 96]);
    });

    test('a small plant between her and the free ground is no wall, a trunk is', () => {
      const shutMiddle = (x: number, y: number) => x === 160 && y === 96;
      const plant = foot(118, 96, 4, 118);
      expect(hopLanding({ air: () => true, walk: flat, shut: shutMiddle, discs: [plant] }, from, [1, 0], [2, 1])).toEqual([154, 96]);
      expect(hopLanding({ air: () => true, walk: flat, shut: shutMiddle, discs: [foot(118, 96, 4)] }, from, [1, 0], [2, 1])).toBeUndefined();
    });
  });

  test('a wall, a tree or deep water ahead is refused as before', () => {
    const walk = walkRule();
    let none = 0;
    for (let y = 1; y < base.map.height - 1; y++) for (let x = 1; x < base.map.width - 1; x++) {
      if (!stands(x, y)) continue;
      for (const way of FACING) if (aim([x, y], way[0]) === undefined) {
        none++;
        expect(lands(walk, mid(x), mid(y), way)).toBeUndefined();
      }
    }
    expect(none).toBeGreaterThan(50);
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
          // the water's drawn edge is flown over as the water is (jump-water.test.ts)
          if (d.flat) return false;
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

describe('the threshold of the night ruins is not reached while the arch is shut', () => {
  test('its two tiles and the heap before them are shut, and from the places round them no standing jump lands on the two and no flight goes over them', () => {
    const slot = base.map.slots.find((q) => q.id === 'core/night-threshold')!;
    const way = base.map.slots.find((q) => q.id === 'core/arch-way')!;
    const on = ([x, y]: Tile, r: { x: number; y: number; w: number; h: number }): boolean => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    const feet = makeWalkable(base, true);
    const tiles: Tile[] = [];
    for (let y = slot.y; y < slot.y + slot.h; y++) for (let x = slot.x; x < slot.x + slot.w; x++) tiles.push([x, y]);
    expect(tiles.length).toBe(2);
    // the heap between the arch and the threshold: rows 8 and 9 of the way, which no jump may take for ground either
    for (const y of [slot.y - 2, slot.y - 1]) for (let x = slot.x; x < slot.x + slot.w; x++) expect([walkable(x, y, state.player), feet(x, y, state.player)], `${x},${y} under the heap`).toEqual([false, false]);
    for (const [x, y] of tiles) {
      expect([walkable(x, y, state.player), feet(x, y, state.player)], `${x},${y} shut`).toEqual([false, false]);
      expect(feet(x, y, { ...state.player, restored: ['core/arch-way'] }), `${x},${y} once the arch is open`).toBe(true);
    }
    const walk = walkRule();
    const under = (x: number, y: number) => feet(x, y, state.player);
    const ground: FlightGround = { rule: flightRule(base, under), air: (x, y) => under(x, y) || isGap(base, x, y), walk, land: (x, y) => stands(x, y), shut: inBlock, discs: land };
    const air = base.params.jump.air_ms;
    const diag = Math.SQRT1_2;
    const ways = [[1, 0], [0, 1], [-1, 0], [0, -1], [diag, diag], [-diag, diag], [diag, -diag], [-diag, -diag]] as const;
    let north = 0;
    let south = 0;
    let flown = 0;
    for (let y = (way.y - 4) * ART_PX + 4; y < (way.y + way.h + 4) * ART_PX; y += 16) for (let x = (way.x - 4) * ART_PX + 4; x < (way.x + way.w + 4) * ART_PX; x += 16) {
      const at = tileOf(x, y);
      if (!boxFree(x, y, walk, near(x, y)) || inBlock(x, y)) continue;
      expect(on(at, slot), `${x},${y} stands on it`).toBe(false);
      if (at[1] < slot.y) north++;
      else south++;
      for (const w of FACING) {
        const to = lands(walk, x, y, w);
        if (to) expect(on(tileOf(...to), slot), `${x},${y} hops ${w[0]}`).toBe(false);
      }
      for (const gait of ['walk', 'run'] as const) for (const w of ways) {
        const f = planFlight(ground, [x, y], w, ART_PX / gaitStepMs(base, state, gait), air);
        if (!f) continue;
        flown++;
        const far = Math.hypot(f.to[0] - x, f.to[1] - y);
        for (let d = 0; d <= far; d += 4) if (on(tileOf(x + w[0] * d, y + w[1] * d), slot)) throw new Error(`${x},${y} by ${w} at a ${gait} flies over it`);
        expect(on(f.tile, slot), `${x},${y} by ${w} at a ${gait}`).toBe(false);
      }
    }
    expect(Math.min(north, south)).toBeGreaterThan(50);
    expect(flown).toBeGreaterThan(1000);
  }, 120_000);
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
