/**
 * The way under the broken arch while the player clears it (`restore.work`), walked on the painted land from both sides, in every state it can be left in: what still stands holds her, by its
 * own drawn line; what is gone lets her on; and where she comes to stand the next thing is in reach of a blow, and what stops her is drawn at her feet.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { type Bundle, type Tile, clearedKeys, findSlot, makeWalkable, near, newState, nextStage, stageRect, step } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlockLine, type BlocksFile, clearedPieces, landDiscs, standingBlocks } from '../src/painted-blocks';
import { ART_PX, BODY_BOX, type Disc, FOOT_DRAWN, type Open, Walker, boxFree, canEnter } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

type P = readonly [number, number];
const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(GAME, ...p), 'utf8')) as T;
const scene = read<{
  width: number;
  height: number;
  feet: [number, number, number][];
  objects: { kind: string; x0: number; y0: number; w: number; h: number }[];
  tiles: { units: { alpha: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] };
}>('public', 'painted', 'valley-v1', 'scene.json');
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
const trees = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const { stones } = read<{ stones: { id: string; x: number; y: number; w: number; h: number; sx: number; sy: number; fx: number; fy: number }[] }>('painted', 'valley-v1.woods.json');
const { feet } = read<{ feet: string[] }>('painted', 'valley-v1.rests.json');
const WAY = 'core/arch-way';
/** a tile's time at a walk, ms */
const PACE = 364;
const b: Bundle = loadBundle();
const def = b.restores[WAY]!;
const { stages } = def.work!;
const slot = findSlot(b.map, WAY)!;
/** A foot line this near her feet is what holds her: something drawn is there. */
const HELD = 16;
/** The soles are drawn this far under the feet that stop, px, and what stops her lies within this of them (the rule and its numbers: seen-stops.test.ts, decisions/2026-12-26-what-stops-the-player-is-seen.md). */
const SOLES = 12;
const FAR = 8;
const OY = 1 + PAINTED_TOP_ROWS;

function footIn(ref: string): Foot {
  const info = b.sprites[ref]!;
  const [, creator, , ...file] = info.url.split('/');
  const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
  const data = new Uint8Array(info.w * info.h * 4);
  for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
  return footOf(data, info.w, info.h, 4 / info.density!)!;
}

const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const newcomer = started.state;

/** The drawn feet of a body, in the land's own px. */
const drawn = (x: number, y: number): P => [x - ART_PX, y + FOOT_DRAWN - OY * ART_PX];
const sides = (l: BlockLine): [P, P][] => {
  const pts = l.pts as P[];
  return pts.slice(0, -1).map((p, i): [P, P] => [p, pts[i + 1]!]).concat(l.closed ? [[pts[pts.length - 1]!, pts[0]!]] : []);
};
const crosses = (a: P, z: P, [c, d]: [P, P]): boolean => {
  const s = (p: P, q: P, r: P): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return s(a, z, c) * s(a, z, d) < 0 && s(c, d, a) * s(c, d, z) < 0;
};
const apart = ([x, y]: P, [[ax, ay], [bx, by]]: [P, P]): number => {
  const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
};

/** 1 where something is drawn once `left` has gone: the cut pieces, the walls and the stones laid again; crowns and bushes are no reason for a stop */
const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(GAME, 'public', 'painted', 'valley-v1', u.alpha))) }));
const walls = JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-walls-alpha.json'), 'utf8')) as { runs: [x: number, y: number, n: number][] };
const { pieces } = read<{ pieces: Record<string, string> }>('painted', 'valley-v1.pieces.json');
const stoneSheet = readPng(join(GAME, 'painted', 'valley-v1.woods.png'));
function drawnWithout(left: ReadonlySet<string>): Uint8Array {
  const on = new Uint8Array(scene.width * scene.height);
  const lay = (x0: number, y0: number, w: number, h: number, seen: (x: number, y: number) => boolean): void => {
    for (let y = Math.max(0, -y0); y < h && y0 + y < scene.height; y++) for (let x = Math.max(0, -x0); x < w && x0 + x < scene.width; x++) if (seen(x, y)) on[(y0 + y) * scene.width + x0 + x] = 1;
  };
  scene.objects.forEach((o, i) => {
    if (/^(oak|pine|bush)$/.test(o.kind) || left.has(pieces[i]!)) return;
    const [unit, sx, sy] = scene.tiles.pieces[i]!;
    const { wide, alpha } = sheets[unit]!;
    lay(o.x0, o.y0, o.w, o.h, (x, y) => alpha[(sy + y) * wide + sx + x]! > 127);
  });
  for (const [x, y, n] of walls.runs) on.fill(1, y * scene.width + x, y * scene.width + x + n);
  for (const q of stones) if (!left.has(q.id)) lay(Math.round(q.x - q.fx), Math.round(q.y - q.fy), q.w, q.h, (x, y) => stoneSheet.data[((q.sy + y) * stoneSheet.width + q.sx + x) * 4 + 3]! > 127);
  return on;
}

/** The ground about the arch with this much gone from each end. */
function ground(gone: [number, number], whole = false) {
  const player = { ...newcomer.player, restored: ['core/old-bridge', ...(whole ? [WAY] : [])], ...(gone[0] + gone[1] > 0 ? { quarried: { [WAY]: gone } } : {}) };
  const state = { ...newcomer, player };
  const walkable = makeWalkable(b, true);
  const s = { tick: 0, pos: [23, 12] as [number, number], state };
  const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), s, x, y, from, true);
  // what the game's walk is held to (world.ts bodyWalk): the map's rule with the bare ground her body alone walks on
  const bare = bodyGroundOf(b, walkable, undefined, () => player);
  const open: Open = (x, y, from) => bare.open(land, x, y, from);
  const lines = standingBlocks(blocks, clearedKeys(b.restores, player))!;
  const all = kitFeetOf(b, footIn, {}, feet)({ tick: 0, state } as never, landDiscs(1, OY)(lines, [scene, () => scene.feet], [trees, () => trees]));
  const discs = all.filter((d) => d.x > 1200 && d.x < 1800 && d.y > 600 && d.y < 1300);
  const first = new Walker() as unknown as { outline: unknown; learn(d: readonly Disc[]): void };
  first.learn(discs);
  const body = (x: number, y: number): Walker => {
    const w = new Walker();
    (w as unknown as { outline: unknown }).outline = first.outline;
    [w.x, w.y] = [x, y];
    return w;
  };
  return { open, discs, body, player, walkable, gone: new Set(clearedPieces(blocks, clearedKeys(b.restores, player))), free: (x: number, y: number) => boxFree(x, y, land, discs), bare, lines: lines.lines, stand: lines.lines.filter((l) => l.until?.startsWith(`${WAY}#`)) };
}

const STATES = Array.from({ length: stages.length }, (_, first) => Array.from({ length: stages.length - first }, (_, last): [number, number] => [first, last])).flat();
const SIDES = [
  { from: 'north', start: [1504, 736], y0: slot.y - 1, way: [[0, 1], [-1, 1], [1, 1]] },
  { from: 'south', start: [1568, 1120], y0: slot.y + slot.h - 1, way: [[0, -1], [-1, -1], [1, -1]] },
] as const;

describe.each(STATES)('%i gone from the north and %i from the south', (first, last) => {
  const g = ground([first, last]);

  test('every thing of the way that stands has its line, and none that is gone', () => {
    const left = stages.slice(first, stages.length - last).map((st) => `${WAY}#${st.id}`);
    expect([...new Set(g.stand.map((l) => l.until!))].sort()).toEqual([...left].sort());
  });

  // the last thing standing lies on one tile of a row of two: the tile beside it is open, and the way goes on past it to the far side
  const besideLast = first + last === stages.length - 1 && stages[first]!.w < slot.w;

  test.each(SIDES)('from the $from: no standing line is crossed, and she comes to stand at the next thing, or walks out past the last one', ({ from, y0, way }) => {
    const crossed: string[] = [];
    const lost: string[] = [];
    let walks = 0;
    let reached = 0;
    let through = 0;
    for (let x = slot.x * ART_PX + 8; x < (slot.x + slot.w) * ART_PX; x += 8) for (let y = y0 * ART_PX + 4; y < (y0 + 1) * ART_PX; y += 12) {
      if (!g.free(x, y)) continue;
      for (const dir of way) {
        walks++;
        const w = g.body(x, y);
        let prev = drawn(w.x, w.y);
        for (let f = 0; f < 240; f++) {
          w.frame(dir, 1000 / 60, PACE, g.open, g.discs);
          const now = drawn(w.x, w.y);
          const hit = g.stand.find((l) => sides(l).some((q) => crosses(prev, now, q)));
          if (hit) { crossed.push(`${x},${y} ${dir}: ${hit.id}`); break; }
          prev = now;
        }
        if (dir[0] !== 0) continue;
        const at: Tile = [Math.floor(w.x / ART_PX), Math.floor(w.y / ART_PX)];
        const next = nextStage(def, slot, [first, last], at)!;
        const inReach = near(at, stageRect(slot, next.stage));
        if (inReach) reached++;
        const out = from === 'north' ? at[1] >= slot.y + slot.h : at[1] < slot.y;
        if (out && besideLast) { through++; continue; }
        // out of reach only where another thing's drawn line holds her: the arch's own posts
        if (!inReach && !g.lines.some((l) => sides(l).some((q) => apart(prev, q) <= HELD))) lost.push(`${x},${y} stands at ${at} (feet ${prev.map(Math.round)}), ${next.stage.id} next`);
      }
    }
    expect(walks).toBeGreaterThan(20);
    expect(reached).toBeGreaterThan(5);
    expect(crossed).toEqual([]);
    expect(lost).toEqual([]);
    expect(through > 0).toBe(besideLast);
  });

  test.each(SIDES)('from the $from: a tile still shut stops her with something drawn within 8 px of her drawn feet', ({ from, start }) => {
    const now = drawnWithout(g.gone);
    const nearest = (x: number, y: number): number => {
      let best = 99;
      for (let py = Math.floor(y - 48); py <= y + SOLES + 48; py++) for (let px = Math.floor(x - 48); px <= x + 48; px++) {
        if (now[py * scene.width + px]) best = Math.min(best, Math.hypot(px - x, py - Math.min(Math.max(py, y), y + SOLES)));
      }
      return best;
    };
    const STEP = 4;
    const seen = new Set<string>();
    const queue: P[] = [];
    const visit = (x: number, y: number): void => {
      if (x < 22 * ART_PX || x > 25 * ART_PX || y < 11 * ART_PX || y > 18 * ART_PX || seen.has(`${x},${y}`) || !g.free(x, y)) return;
      seen.add(`${x},${y}`);
      queue.push([x, y]);
    };
    visit(start[0], start[1]);
    expect(queue.length, 'the start stands free').toBe(1);
    const worst: Record<string, { px: number; at: string }> = {};
    const within = (at: number, t: number): number => Math.min(Math.max(at, t * ART_PX + 2), t * ART_PX + ART_PX - 2);
    const span = (at: number, half: number): number[] => [...new Set([Math.floor((at - half + 0.01) / ART_PX), Math.floor((at + half - 0.01) / ART_PX)])];
    for (let q = queue.pop(); q; q = queue.pop()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [x, y] = q;
      visit(x + dx * STEP, y + dy * STEP);
      // the tiles of the way alone, met from the way: 22,14 beside it and 24,15 from the east are named in seen-stops.test.ts
      for (const tx of span(x + dx * STEP, BODY_BOX.w / 2)) for (const ty of span(y + dy * STEP, BODY_BOX.h / 2)) {
        if (tx < slot.x || tx >= slot.x + slot.w || ty < slot.y || ty >= slot.y + slot.h || g.walkable(tx, ty, g.player)) continue;
        const [cx, cy] = drawn(dx ? x + dx * (BODY_BOX.w / 2 + 2) : within(x, tx), dy ? y + dy * (BODY_BOX.h / 2 + 2) : within(y, ty));
        const px = nearest(cx, cy);
        if (px > (worst[`${tx},${ty}`]?.px ?? -1)) worst[`${tx},${ty}`] = { px, at: `${cx},${cy}` };
      }
    }
    console.log(`STOPS ${from} ${first}/${last} ${Object.entries(worst).map(([id, { px, at }]) => `${id} ${px.toFixed(1)} at ${at}`).join(' | ')}`);
    expect(Object.entries(worst).filter(([, { px }]) => px > FAR).map(([id, { px, at }]) => `${id}: ${px.toFixed(1)} px at ${at}`)).toEqual([]);
  });
});

// 24,15 is bare ground her body walks on from the east while the map shuts it (body-ground.json); its own stones gone, it is a tile of the way like the others
describe.each([['the last thing on it has gone', [0, 1], false], ['the way is open', [0, 0], true]] as [string, [number, number], boolean][])('24,15 once %s', (_, gone, whole) => {
  const g = ground(gone, whole);
  const T: Tile = [24, 15];
  const sides: [string, P, P, Tile][] = [['south', [1568, 1120], [0, -1], [24, 17]], ['east', [1608, 968], [-1, 0], [25, 15]], ...(whole ? [['north', [1568, 950], [0, 1], [24, 14]], ['west', [1504, 1000], [1, 0], [23, 15]]] as [string, P, P, Tile][] : [])];

  test.each(sides)('she walks on it from the %s and is told on it, one tile at a time', (_side, at, dir, from) => {
    expect(g.free(at[0], at[1]), 'the start stands free').toBe(true);
    const w = g.body(at[0], at[1]);
    let told: Tile = from;
    for (let f = 0; f < 90 && !(told[0] === T[0] && told[1] === T[1]); f++) {
      w.frame(dir, 1000 / 60, PACE, g.open, g.discs);
      for (const t of g.bare.told(w.x, w.y, told)) {
        expect(g.walkable(t[0], t[1], g.player), `${t} is open to the kernel`).toBe(true);
        told = [t[0], t[1]];
      }
    }
    expect(told).toEqual(T);
  });

  test('told on the east side while its stones leave, she is told on it at her next step and is not moved', () => {
    expect(g.bare.holds(24, 15, [25, 15])).toBe(true);
    expect(g.bare.told(1590, 1000, [25, 15])).toEqual([T]);
  });
});

test('24,15 with its stones standing is met from the east alone', () => {
  const g = ground([3, 0]);
  expect(g.open(24, 15, [25, 15])).toBe(true);
  for (const from of [[24, 14], [24, 16], [23, 15]] as Tile[]) expect(g.open(24, 15, from), `${from}`).toBe(false);
});

test('one thing leaves: its own feet go, and every other foot of the land is the same object as before', () => {
  const list = landDiscs(1, OY);
  const at = (gone: [number, number]) =>
    list(standingBlocks(blocks, clearedKeys(b.restores, { restored: ['core/old-bridge'], quarried: { [WAY]: gone } })), [scene, () => scene.feet], [trees, () => trees]);
  // the order from the north, then the one from the south: a foot made anew costs the walker a whole outline in one frame (walking.ts Outline.learn)
  for (const order of [[[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [0, 1], [0, 2], [0, 3]]] as [number, number][][]) {
    for (const [k, gone] of order.slice(1).entries()) {
      const before = at(order[k]!);
      const after = at(gone);
      const stage = stages[gone[0] > 0 ? k : stages.length - 1 - k]!.id;
      const own = new Set(list({ ...blocks, lines: blocks.lines.filter((l) => l.until === `${WAY}#${stage}`) }));
      expect(own.size, stage).toBeGreaterThan(0);
      const had = new Set(before);
      expect(after.filter((d) => !had.has(d)), `${stage}: a foot made anew`).toEqual([]);
      const has = new Set(after);
      const left = before.filter((d) => !has.has(d));
      expect(left.length, stage).toBe(own.size);
      expect(left.every((d) => own.has(d)), `${stage}: only its own feet leave`).toBe(true);
    }
  }
});
