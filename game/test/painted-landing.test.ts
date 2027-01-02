/**
 * Nothing but her own walk decides which side of a drawn foot line she stands on (DECISIONS 2026-12-23). The kernel knows tiles, never the lines, and whatever sets her down
 * without a walk is held to the lines: a hop comes down on free ground of the tile it aims at (`hopLanding`), its middle asked only when her own line has none, and a tile handed back is left for the nearest clear one (`World.stepOutOfBlocks`, the step a save takes). A knock-back and a dodge are the kernel's
 * (`fight.ts`), and today they move nobody: the valley fight runs on a copy of her state whose tile is taken from the game every pulse (`fight-on.ts`, `mirror`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type Tile, flightRule, gaitStepMs, isGap, levelAt, makeWalkable, newState, step } from '@game/kernel';
import { type FlightGround, hopLanding, planFlight } from '../src/flight';
import { footOf, kitFeetOf } from '../src/kit-feet';
import { type BlocksFile, blockFeet, chainOf, closedRings, insidePolygon, landDiscs } from '../src/painted-blocks';
import type { Facing, GameSession } from '../src/session-surface';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, type Disc, type Open, boxFree, canEnter, jumpTarget, nearestClearTile, segmentFree, stepOutTile, trunkDiscsOf } from '../src/walking';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { valleyLand } from './helpers/valley-jumps';
import { hopLanding as devHop } from './probe-flight-dev';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

const HERE = dirname(fileURLToPath(import.meta.url));
const blocks = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const scene = JSON.parse(readFileSync(join(HERE, '..', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as {
  feet: [number, number, number][];
  objects: { kind: string; x0: number; y0: number; w: number; h: number }[];
  /** the objects' sheets: where each piece is packed, `[unit, x, y]`, and each unit's alpha, one byte a px */
  tiles: { units: { alpha: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] };
};
const O = 1; // the painted valley's map is the content's own, one ring round the scene: scene px (x, y) is world art px (x + 64, y + 64)
const OY = O + PAINTED_TOP_ROWS; // and the rows on top of the map that wait for their paint
const closed = blocks.lines.filter((l) => l.closed);
const rings = closedRings(blocks);
const lineFeet = trunkDiscsOf(blockFeet(blocks), O, OY);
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
const land: Disc[] = [...landDiscs(O, OY)(blocks, [scene, () => scene.feet]), ...posts];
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
const feetOf = (bx: number, by: number): [number, number] => [bx - O * ART_PX, by + FOOT_DRAWN - OY * ART_PX];
/** painted.ts `inBlock`: a body point whose drawn feet stand inside a closed line, or whose foot lies over a line's own feet */
const inBlock = (bx: number, by: number): boolean =>
  rings.some((ring) => insidePolygon(...feetOf(bx, by), ring)) || lineNear(bx, by).some((d) => Math.hypot(bx - d.x, by - d.y) < d.r + FOOT_RADIUS);
/** what the scene hands the jump key: the middle of a tile is in a block */
const shut = (x: number, y: number): boolean => inBlock(mid(x), mid(y));
/** the closed line a tile's middle lies inside, by its id */
const ringOf = (x: number, y: number): string | undefined => closed[rings.findIndex((ring) => insidePolygon(...feetOf(mid(x), mid(y)), ring))]?.id;

const FACING: readonly (readonly [Facing, number, number])[] = [['right', 1, 0], ['left', -1, 0], ['down', 0, 1], ['up', 0, -1]];
/** The nine tiles the map lets her stand on whose middle lies inside a closed line, with the line (23.12; the house's and the river's 24.12, the stone ring's two 25.12). */
const INSIDE: readonly (readonly [x: number, y: number, line: string])[] = [
  // the bridge's south tile: its middle is in the drawn river since the water has an edge (24.12)
  [8, 12, 'water-1'],
  // the west corner of the cliff under the knoll (27.12)
  [8, 16, 'knoll-cliff'],
  [14, 8, 'house-85'],
  [15, 32, 'rock-603'],
  [22, 15, 'ruin-ring-pocket'],
  [22, 16, 'ruin-ring'],
  // open since 26.12: the heap lies on the middle of its tile, and the ground before it is bare
  [22, 18, 'ruin-heap-front'],
  [25, 13, 'ruin-alcove'],
  // the floor between the hall's columns; the heap lies before its south wall (26.12)
  [26, 18, 'hall-heap'],
  [31, 18, 'scarecrow-ring'],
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
const lands = (walk: Open, x: number, y: number, [facing, dx, dy]: (typeof FACING)[number], on: Land = today): readonly [number, number] | undefined => {
  const to = aim(tileOf(x, y), facing);
  if (!to) return undefined;
  return hopLanding({ air: (tx, ty) => stands(tx, ty) || isGap(base, tx, ty), walk, shut: on.inBlock, discs: on.near(x, y) }, [x, y], [dx, dy], to);
};

/** A land of drawn lines: today's, or one with a line more. */
interface Land { file: BlocksFile; near: (x: number, y: number) => Disc[]; inBlock: (x: number, y: number) => boolean }
const today: Land = { file: blocks, near, inBlock };
const landWith = (file: BlocksFile): Land => {
  const about = nearOf([...landDiscs(O, OY)(file, [scene, () => scene.feet]), ...posts]);
  const feet = nearOf(trunkDiscsOf(blockFeet(file), O, OY));
  const shutBy = closedRings(file);
  return {
    file,
    near: about,
    inBlock: (x, y) => shutBy.some((ring) => insidePolygon(...feetOf(x, y), ring)) || feet(x, y).some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS),
  };
};

/** A jump from standing that is refused although the ground a tile ahead is free, with what stands on the way there. */
interface Refusal {
  press: string;
  aimed: Tile;
  /** the ids of the foot lines on the way, and the trunks and posts by number */
  lines: string[];
  others: string[];
}
/** The feet of a land by what they belong to. */
const namedFeet = (file: BlocksFile): { line?: string; other?: string; d: Disc }[] => [
  ...file.lines.flatMap((l) => trunkDiscsOf(blockFeet({ ...file, lines: [l] }), O, OY).map((d) => ({ line: l.id, d }))),
  ...trunkDiscsOf(scene.feet, O, OY).map((d, i) => ({ other: `foot ${i}`, d })),
  ...posts.map((d, i) => ({ other: `post ${i}`, d })),
];
/** Tells what stands on the way of a refused jump, looked at every 4 px of it. */
const wayOf = (file: BlocksFile) => {
  const all = namedFeet(file);
  return (x: number, y: number, [facing, dx, dy]: (typeof FACING)[number], aimed: Tile): Refusal => {
    const close = all.filter(({ d }) => Math.abs(d.x - x) < 2 * ART_PX && Math.abs(d.y - y) < 2 * ART_PX);
    const met = new Set<{ line?: string; other?: string }>();
    const lines = new Set<string>();
    for (let far = 4; far <= ART_PX; far += 4) {
      const [px, py] = [x + dx * far, y + dy * far];
      for (const f of close) if (Math.hypot(px - f.d.x, py - f.d.y) < f.d.r + FOOT_RADIUS) met.add(f);
      for (const l of file.lines) if (l.closed && insidePolygon(...feetOf(px, py), l.pts)) lines.add(l.id);
    }
    for (const f of met) if (f.line !== undefined) lines.add(f.line);
    return { press: `${x},${y} ${facing}`, aimed, lines: [...lines].sort(), others: [...new Set([...met].flatMap((f) => f.other ?? []))].sort() };
  };
};
/** Every refused jump whose place lies in a box of tiles. */
const refusalsOf = (on: Land, [x0, y0, x1, y1]: readonly [number, number, number, number]): Refusal[] => {
  const walk = walkRule();
  const free = (x: number, y: number) => boxFree(x, y, walk, on.near(x, y)) && !on.inBlock(x, y);
  const why = wayOf(on.file);
  const found: Refusal[] = [];
  for (let y = y0 * ART_PX + 8; y < y1 * ART_PX; y += 16) for (let x = x0 * ART_PX + 8; x < x1 * ART_PX; x += 16) {
    const at = tileOf(x, y);
    if (!stands(at[0], at[1]) || !free(x, y)) continue;
    for (const way of FACING) {
      const ahead = [x + way[1] * ART_PX, y + way[2] * ART_PX] as const;
      if (!stands(...tileOf(...ahead)) || !free(...ahead) || lands(walk, x, y, way, on)) continue;
      const aimed = aim(at, way[0]) ?? tileOf(...ahead);
      found.push(why(x, y, way, aimed));
    }
  }
  return found;
};
const wholeLand = (): Refusal[] => refusalsOf(today, [1, 1, base.map.width - 1, base.map.height - 1]);

/** The drawn px of the land's cut pieces, in scene px, without the leaves: a crown has no foot, its trunk has the scene's own. */
const drawnPieces = (): { id: number; x0: number; y0: number; x1: number; y1: number; px: [number, number][] }[] => {
  const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(HERE, '..', 'public', 'painted', 'valley-v1', u.alpha))) }));
  return scene.objects.flatMap((o, id) => {
    if (/oak|pine|bush/.test(o.kind)) return [];
    const [unit, sx, sy] = scene.tiles.pieces[id]!;
    const { wide, alpha } = sheets[unit]!;
    const px: [number, number][] = [];
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (alpha[(sy + y) * wide + sx + x]! > 127) px.push([o.x0 + x, o.y0 + y]);
    return px.length ? [{ id, x0: o.x0, y0: o.y0, x1: o.x0 + o.w, y1: o.y0 + o.h, px }] : [];
  });
};
/** How far a line's farthest foot lies from the drawn px of its piece: the piece that comes nearest to all of its feet. */
const gapOf = (pieces: ReturnType<typeof drawnPieces>, line: BlocksFile['lines'][number]): { gap: number; piece: number } => {
  const feet = chainOf(line);
  let best = { gap: Infinity, piece: -1 };
  for (const p of pieces) {
    let worst = 0;
    for (const [x, y] of feet) {
      if (worst >= best.gap) break;
      const box = Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(p.y0 - y, 0, y - p.y1));
      let near = box >= best.gap ? box : Infinity;
      if (near === Infinity) for (const [px, py] of p.px) near = Math.min(near, Math.hypot(px - x, py - y));
      worst = Math.max(worst, near);
    }
    if (worst < best.gap) best = { gap: worst, piece: p.id };
  }
  return best;
};
/** The farthest a foot of today's lines lies from the drawing of its own piece, scene px: `ruin-hole-heap` from piece 242, 13.8; the next is `stall-91` from piece 91, 11.6. */
const OWN_GAP = 13.9;
/** The lines painted into the ground picture have no piece: each was looked at, and is named with its place in `valley-v1.solids.json`, which holds to the ground pictures it was read from (painted-solids.test.ts). */
const painted = new Set((JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.solids.json'), 'utf8')) as { ground: { line?: string }[] }).ground.flatMap((g) => g.line ?? []));
/** The refusing lines that lie at nothing drawn. */
const undrawn = (file: BlocksFile, found: readonly Refusal[]): string[] => {
  const pieces = drawnPieces();
  const refusing = new Set(found.flatMap((r) => r.lines));
  const own = file.lines.filter((l) => refusing.has(l.id) && !painted.has(l.id)).map((l) => ({ id: l.id, ...gapOf(pieces, l) }));
  own.sort((a, b) => b.gap - a.gap);
  console.log(`${refusing.size} lines refuse a jump, ${refusing.size - own.length} of them painted into the ground; farthest from their piece: ${own.slice(0, 4).map((l) => `${l.id} ${l.gap.toFixed(1)} px from piece ${l.piece}`).join(', ')}`);
  return own.filter((l) => l.gap > OWN_GAP).map((l) => `${l.id}: ${l.gap.toFixed(1)} px from piece ${l.piece}`);
};

describe('a jump from standing comes down on free ground', () => {
  test('the tiles she can stand on whose middle lies inside a closed line are these ten', () => {
    const inside = blocked.flatMap(([x, y]) => { const line = ringOf(x, y); return line === undefined ? [] : [[x, y, line] as const]; });
    expect(inside.sort((a, b) => a[0] - b[0])).toEqual(INSIDE);
    // the rest lie on the feet of a fence, a wall or a heap: 32 tiles in all by the map's ground and props on 23.12
    expect(blocked.length).toBeGreaterThan(INSIDE.length);
  });

  // the first row was 1310,1032 into tile 21,16: that ground is the strip `ruin-post-nook` shuts now (#2078), and 32,18 is as narrow (landings on 7 rows of 2 px, there 8)
  // the places the walk's lane and the play lead met it: the middle of the tile ahead lies on a wall's, a ring's, a log's or a heap's drawn feet
  test.each([
    [2016, 1208, 'right', 32, 18],
    [1696, 928, 'up', 26, 13],
    [1376, 1120, 'up', 21, 16],
    [992, 1120, 'down', 15, 18],
    [1504, 1056, 'down', 23, 17],
  ] as const)('from %i,%i facing %s she lands on %i,%i, straight ahead', (x, y, facing, tx, ty) => {
    const way = FACING.find(([f]) => f === facing)!;
    expect(shut(tx, ty), 'its middle is on a line').toBe(true);
    const to = lands(walkRule(), x, y, way)!;
    expect(to, 'she is not refused').toBeDefined();
    expect(tileOf(...to)).toEqual([tx, ty]);
    expect(way[1] ? to[1] - y : to[0] - x, 'on her own line').toBe(0);
  });

  test('from every free place, four ways: never into a line, never to ground cut off that the hop to the middle did not reach', () => {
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
    /** over water, and between two levels, there is no walk: the jump back from the landing is the way home */
    const hopsBack = (at: readonly [number, number], to: readonly [number, number], [facing, dx, dy]: (typeof FACING)[number]): boolean => {
      const [a, b] = [tileOf(...at), tileOf(...to)];
      if (Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) < 2 && levelAt(base.map, ...a) === levelAt(base.map, ...b)) return false;
      const home = lands(walk, to[0], to[1], FACING.find(([f, x, y]) => f !== facing && x === -dx + 0 && y === -dy + 0)!);
      return home !== undefined && joined(at, home);
    };
    let places = 0;
    let refusedBefore = 0;
    const from = new Set<string>();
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
        // a landing of today's, the middle, is no new one; any other lies a free walk ahead, or a walk from the middle she was set on before: not cut off, not over a wall or a post; over water or between levels, the jump back takes her home
        const same = to && before && to[0] === before[0] && to[1] === before[1];
        if (to && !same && !segmentFree([x, y], to, walk, near(x, y)) && !(before && (segmentFree(to, before, walk, near(x, y)) || joined(before, to))) && !hopsBack([x, y], to, way)) cutOff.push(`${press} -> ${to.join()}`);
        const ahead = [x + way[1] * ART_PX, y + way[2] * ART_PX] as const;
        if (!stands(...tileOf(...ahead)) || !free(...ahead)) continue;
        if (!before) { refusedBefore++; from.add(`${x},${y}`); }
      }
    }
    expect(into).toEqual([]);
    expect(cutOff).toEqual([]);
    // the case is still there to be judged: 925 presses from 833 of 10149 places on 25.12
    expect(places).toBeGreaterThan(9000);
    expect(from.size).toBeGreaterThan(750);
    expect(refusedBefore).toBeGreaterThan(800);
  }, 120_000);

  describe('free ground a tile ahead is refused', () => {
    let found: Refusal[];
    beforeAll(() => { found = wholeLand(); }, 120_000);
    const unseen = (all: readonly Refusal[]) => all.filter((r) => !r.lines.length && !r.others.length);

    test('with nothing drawn on the way nowhere; past a log, a rock, a wall or a trunk a refusal is right play, and only counted', () => {
      const by = new Map<string, number>();
      for (const r of found) for (const id of [...r.lines, ...(r.others.length ? ['a trunk or a post'] : [])]) by.set(id, (by.get(id) ?? 0) + 1);
      console.log(`${found.length} jumps refused, ${unseen(found).length} with nothing drawn on the way: ${unseen(found).map((r) => `${r.press} to tile ${r.aimed.join()}`).join('; ')}`);
      console.log(`what stands on the way of the others: ${[...by].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n}`).join(', ')}`);
      // a jump is never refused for a change of level alone (G68): the seven that were, at the foot of the step up to 36,14 and 38,15, are gone
      expect(unseen(found)).toEqual([]);
    });

    test('a line that refuses a jump lies at the drawing of its own piece, or is named as painted into the ground', () => {
      expect(found.length).toBeGreaterThan(100);
      expect(undrawn(blocks, found), 'lay the line on its thing; one that has no piece is looked at and named in valley-v1.solids.json').toEqual([]);
    }, 120_000);

    test('a line laid on bare ground is found, whatever the count', () => {
      // tile 31,28 is open meadow: no piece within 60 px, no foot within 90; the line runs across its middle
      const [tx, ty] = [31, 28];
      const [x, y] = feetOf(mid(tx), mid(ty));
      const file: BlocksFile = { ...blocks, lines: [...blocks.lines, { id: 'laid-on-nothing', kind: 'fence', height: 20, pts: [[x - 24, y], [x + 24, y]] }] };
      const box = [tx - 2, ty - 2, tx + 3, ty + 3] as const;
      const before = refusalsOf(today, box);
      const after = refusalsOf(landWith(file), box);
      console.log(`round tile ${tx},${ty}: ${before.length} jumps refused, ${after.length} with the line laid on nothing`);
      expect(before.flatMap((r) => r.lines)).not.toContain('laid-on-nothing');
      expect(after.flatMap((r) => r.lines)).toContain('laid-on-nothing');
      expect(unseen(after).length, 'the count of the unseen does not see it').toBe(unseen(before).length);
      expect(undrawn(file, after).join()).toMatch(/^laid-on-nothing: /);
    }, 120_000);
  });

  // refused until a change of level alone refused no jump (G68); rows of the painted map, which has five more on top since 27.12
  test.each([
    [2344, 1016, 'up', 36, 14],
    [2392, 1016, 'right', 38, 15],
    [2408, 1016, 'right', 38, 15],
  ] as const)('from %i,%i facing %s she goes up a level to %i,%i, whose middle is drawn on', (x, y, facing, tx, ty) => {
    const way = FACING.find(([f]) => f === facing)!;
    expect(shut(tx, ty), 'its middle is on a line').toBe(true);
    expect(levelAt(base.map, tx, ty) - levelAt(base.map, ...tileOf(x, y)), 'one level up').toBe(1);
    const to = lands(walkRule(), x, y, way);
    expect(to, 'she is not refused').toBeDefined();
    expect(tileOf(...to!)).toEqual([tx, ty]);
    expect(inBlock(...to!), 'on no line').toBe(false);
    expect(segmentFree([x, y], to!, (a, b) => stands(a, b), near(x, y)), 'nothing but the level lies between').toBe(true);
  });

  test.each([
    [296, 648, 'up', 4, 9, 1],
    [2344, 952, 'down', 36, 15, -1],
  ] as const)('from %i,%i facing %s she lands straight ahead on %i,%i, whose middle is clear but a foot reaches her there', (x, y, facing, tx, ty, up) => {
    const way = FACING.find(([f]) => f === facing)!;
    expect(shut(tx, ty), 'its middle is on no line').toBe(false);
    expect(boxFree(mid(tx), mid(ty), walkRule(), near(x, y)), 'a foot reaches her on its middle').toBe(false);
    expect(levelAt(base.map, tx, ty) - levelAt(base.map, ...tileOf(x, y)), 'levels up').toBe(up);
    const to = lands(walkRule(), x, y, way)!;
    expect(tileOf(...to)).toEqual([tx, ty]);
    expect(to[0], 'on her own line').toBe(x);
    expect(boxFree(...to, walkRule(), near(x, y)), 'on free ground').toBe(true);
  });

  test('two levels up are refused, and so is a tile one level up behind something drawn or behind a wall', () => {
    const kept = [base, walkable] as const;
    const [x, y] = [2344, 1016];
    const up = FACING.find(([f]) => f === 'up')!;
    try {
      const raised = levelAt(base.map, 36, 14) + 1;
      base = { ...base, map: { ...base.map, levels: base.map.levels!.map((row, j) => (j === 14 ? `${row.slice(0, 36)}${raised}${row.slice(37)}` : row)) } };
      walkable = makeWalkable(base);
      expect(lands(walkRule(), x, y, up), 'two levels up').toBeUndefined();
    } finally {
      [base, walkable] = kept;
    }
    const walk = walkRule();
    const jump = (more: Partial<Parameters<typeof hopLanding>[0]>) => hopLanding({ air: stands, walk, shut: inBlock, discs: near(x, y), ...more }, [x, y], [0, -1], [36, 14]);
    const row = (dy: number, high?: true): Disc[] => [-12, -4, 4, 12].map((d) => ({ x: x + d, y: y - dy, r: 4, ...(high ? { high } : {}) }));
    expect(jump({}), 'the case itself').toBeDefined();
    expect(jump({ discs: [...near(x, y), { x, y: y - 24, r: 4 }] }), 'a post on the way').toBeUndefined();
    expect(jump({ discs: [...near(x, y), ...row(30)] }), 'a fence on the way').toBeUndefined();
    // a wall no jump goes over (`high`): the search over the level never crosses one, wherever on the way it stands
    for (const dy of [20, 30, 40]) expect(jump({ discs: [...near(x, y), ...row(dy, true)] }), `a wall ${dy} px ahead`).toBeUndefined();
    expect(jump({ walk: (a, b, from) => !(a === 36 && b === 14) && walk(a, b, from) }), 'a tile her feet may not be on').toBeUndefined();
    expect(jump({ shut: () => true }), 'the whole tile inside a line').toBeUndefined();
  });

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
    // every second row of the painted ground, from its first: the rows on top that wait for their paint shift the map by an odd number
    for (let y = OY; y < base.map.height - 1; y += 2) for (let x = 1; x < base.map.width - 1; x += 2) {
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
    // 27.12: 990, where there were 1,039: 43 from the last row downwards came down with her soles under the picture's end (land-end-south), 5 lie over the town's west wall, a hut's and two
    // terrace walls that have their lines since, and one crossed the west corner of the knoll's cliff
    expect(made).toBeGreaterThan(980);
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
    [36, 14, [35, 14], [36, 13]],
    [38, 15, [37, 15], [38, 14]],
  ] as const)('%i,%i: the nearest clear tile is one a server refuses, and the step out takes the one her walk reaches', (x, y, nearest, reached) => {
    expect(nearestClearTile([x, y], open, land, inBlock, 2)).toEqual(nearest);
    expect(taken([x, y], nearest).ok).toBe(false);
    expect(stepOutTile([x, y], walkRule([x, y]), land, inBlock)).toEqual(reached);
  });
});

test('probe: develop, the level rule and the old bypass, on the game\'s own ground', () => {
  const L = valleyLand();
  let tick = 0;
  const hops = (x: number, y: number, way: readonly [number, number], to: readonly [number, number]) => {
    const discs = L.near(x, y);
    const g = { air: L.air, walk: L.walk, shut: (px: number, py: number) => inBlock(px, py) || !L.ground.lands(px, py, discs), discs };
    return {
      dev: devHop(g, [x, y], way, to),
      level: hopLanding({ ...g, level: L.level }, [x, y], way, to),
      self: hopLanding({ ...g, level: () => tick++ }, [x, y], way, to),
    };
  };
  const out: string[] = [];
  for (const [x, y, way, tx, ty] of [[2344, 1016, 'up', 36, 14], [2392, 1016, 'right', 38, 15], [2408, 1016, 'right', 38, 15], [296, 648, 'up', 4, 9], [2344, 952, 'down', 36, 15], [2264, 936, 'right', 36, 14], [2392, 1000, 'right', 38, 15]] as const) {
    const w = FACING.find((f) => f[0] === way)!;
    const r = hops(x, y, [w[1], w[2]], [tx, ty]);
    out.push(`${x},${y} ${way} -> ${tx},${ty}: develop ${r.dev} level ${r.level} self ${r.self}`);
  }
  const counts: Record<string, number> = {};
  const samples: string[] = [];
  for (let y = ART_PX + 8; y < (base.map.height - 1) * ART_PX; y += 8) for (let x = ART_PX + 8; x < (base.map.width - 1) * ART_PX; x += 8) {
    const at = tileOf(x, y);
    if (!L.air(at[0], at[1]) || !L.free(x, y)) continue;
    const told = L.toldAt(x, y)[0];
    if (!told) continue;
    for (const way of FACING) {
      const to = aim(told, way[0]);
      if (!to) continue;
      const r = hops(x, y, [way[1], way[2]], to);
      for (const kind of ['level', 'self'] as const) {
        const now = r[kind];
        if (String(r.dev) === String(now)) continue;
        const up = levelAt(base.map, to[0], to[1]) - levelAt(base.map, ...at);
        const name = `${kind}: ${r.dev ? 'place' : 'refused'}->${now ? 'place' : 'refused'} up ${up} ${shut(to[0], to[1]) ? 'drawn' : 'clear'}`;
        counts[name] = (counts[name] ?? 0) + 1;
        if (!now) continue;
        // is she left somewhere she can be told on, and can walk from
        const ends = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => L.held(now[0], now[1], [dx as -1 | 0 | 1, dy as -1 | 0 | 1], 40).at(-1)!);
        if (!L.toldAt(now[0], now[1]).length || !ends.some((e) => Math.hypot(e[0] - now[0], e[1] - now[1]) > 24)) {
          counts[`${kind}: STUCK`] = (counts[`${kind}: STUCK`] ?? 0) + 1;
          if (samples.length < 12) samples.push(`${kind} ${x},${y} ${way[0]} -> ${now} told ${L.toldAt(now[0], now[1]).join(' ')}`);
        }
      }
    }
  }
  console.log('PROBE\n' + out.join('\n') + '\n' + JSON.stringify(counts, null, 1) + '\n' + samples.join('\n'));
}, 240_000);
