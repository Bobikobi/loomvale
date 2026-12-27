/**
 * The walker's edge along the painted water (tools/src/painted-shore.ts): the lines of `valley-v1.blocks.json` and the still water's field say the same, no sole goes further into the
 * drawn water than the bar, and nothing she could reach before is out of reach. The game's own Walker and its own walk rule in node, over the real land, from the wake.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, makeWalkable, npcTile, stepRuleFor } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { TEXEL, isShore, printBlocks, shoreLines, shoreOutlines, wetMask, withShore, type WaterAlpha } from '../../tools/src/painted-shore';
import { bodyGroundOf } from '../src/body-ground';
import { behindTrunk } from '../src/contact';
import { type BlocksFile, blockFeet, closedRings, insidePolygon, landDiscs } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, FACE_DISC_RADIUS, FOOT_DRAWN, FOOT_RADIUS, SOLE_DRAWN, type Disc, type Open, Walker, boxFree, stepOutTile, trunkDiscsOf } from '../src/walking';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

/** the world row the scene's first row lies on, px */
const TOP = (1 + PAINTED_TOP_ROWS) * ART_PX;

const HERE = dirname(fileURLToPath(import.meta.url));
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(HERE, ...p), 'utf8')) as T;
const alpha = read<WaterAlpha>('fixtures', 'valley-shore-alpha.json');
const text = readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8');
const blocks = JSON.parse(text) as BlocksFile;
const scene = read<{ feet: [number, number, number][] }>('..', 'public', 'painted', 'valley-v1', 'scene.json');
const woods = read<{ trees: { x: number; y: number; r: number }[] }>('..', 'public', 'painted', 'valley-v1', 'woods.json');
/** the field the land ships today: the edge has to hold on it too */
const field = readPng(join(HERE, '..', 'public', 'painted', 'valley-v1', 'tiles', 'still-field.png'));
const shipped = Uint8Array.from({ length: field.width * field.height }, (_, i) => (field.data[i * 4 + 3]! >= 128 ? 1 : 0));
/** How far a sole may stand in the drawn water, art px: the wash at the edge, one texel and its corner. */
const WET_MAX = 6;
const wet = wetMask(alpha);
const b: Bundle = loadBundle();
const walkable = makeWalkable(b, true);
const view = { restored: ['core/old-bridge'], camp: [] };
/** the tiles of the land alone, and with the water beside the bank her body may stand in (body-ground.ts): the ground she walks on */
const land: Open = (x, y) => walkable(x, y, view);
const ground = bodyGroundOf(b, walkable);
const open: Open = (x, y, from) => ground.open(land, x, y, from);
const trees: [number, number, number][] = woods.trees.map((t) => [t.x, t.y - 1, t.r]);
const discsOf = (file: BlocksFile): Disc[] => trunkDiscsOf([...scene.feet, ...trees, ...blockFeet(file)], 1, 1 + PAINTED_TOP_ROWS);
const discs = discsOf(blocks);
/** the land as it was: no water's edge and no parapet (the kit pieces' own feet are left out here; with them a corner of bank behind a tree, tile 10,21, is given up too) */
const before = discsOf({ ...blocks, lines: blocks.lines.filter((l) => !isShore(l) && l.kind !== 'parapet') });
type P = [number, number];

/** How far scene point (x, y) lies inside the drawn water, px; the river runs on past the land's rim, and off the land no point is judged. */
function depth(x: number, y: number, field = wet): number {
  const at = (px: number, py: number): boolean => {
    const [tx, ty] = [Math.floor(px / TEXEL), Math.floor(py / TEXEL)];
    return tx < 0 || ty < 0 || tx >= alpha.w || ty >= alpha.h || field[ty * alpha.w + tx] === 1;
  };
  if (x < 0 || y < 0 || x >= alpha.w * TEXEL || y >= alpha.h * TEXEL || !at(x, y)) return 0;
  let least = 64;
  for (let dy = -64; dy <= 64; dy += 2) for (let dx = -64; dx <= 64; dx += 2) if (!at(x + dx, y + dy)) least = Math.min(least, Math.hypot(dx, dy));
  return least;
}
const soleDepth = ([x, y]: P): number => depth(x - ART_PX, y + SOLE_DRAWN - TOP);

/** Every place of an 8 px grid she can walk to from the wake. */
function reach(feet: readonly Disc[], open: Open): P[] {
  const near = new Map<number, Disc[]>();
  for (const d of feet) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const k = (Math.floor(d.x / ART_PX) + i) * 1000 + Math.floor(d.y / ART_PX) + j;
    const list = near.get(k);
    if (list) list.push(d);
    else near.set(k, [d]);
  }
  const free = (x: number, y: number): boolean => boxFree(x, y, open, near.get(Math.floor(x / ART_PX) * 1000 + Math.floor(y / ART_PX)) ?? []);
  const from: P = [b.map.spawn.x * ART_PX + ART_PX / 2, b.map.spawn.y * ART_PX + ART_PX / 2];
  const seen = new Set<number>([from[0] * 10_000 + from[1]]);
  const out: P[] = [from];
  for (let i = 0; i < out.length; i++) {
    const [x, y] = out[i]!;
    for (const [dx, dy] of [[8, 0], [-8, 0], [0, 8], [0, -8]] as const) {
      const k = (x + dx) * 10_000 + y + dy;
      if (seen.has(k) || !free(x + dx, y + dy)) continue;
      seen.add(k);
      out.push([x + dx, y + dy]);
    }
  }
  return out;
}
const tilesOf = (places: readonly P[]): Set<string> => new Set(places.map(([x, y]) => `${Math.floor(x / ART_PX)},${Math.floor(y / ART_PX)}`));
const [was, now] = [reach(before, land), reach(discs, open)];
const rings = closedRings(blocks);
const lines = trunkDiscsOf(blockFeet(blocks), 1, 1 + PAINTED_TOP_ROWS);
const shut = (x: number, y: number): boolean => rings.some((r) => insidePolygon(x - ART_PX, y + FOOT_DRAWN - TOP, r))
  || lines.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS);

describe("the water's edge", () => {
  test("is what the tool makes of the field, and the tool leaves the hand-drawn lines as they are written", () => {
    expect(printBlocks(withShore(blocks, alpha)), 'run `pnpm painted:shore`').toBe(text);
  });

  test('a square pool gives one outline, a foot in from its edge, and a stone in it none', () => {
    const rows = Array.from({ length: 60 }, (_, y) => (y < 10 || y >= 50 ? [60] : y >= 28 && y < 32 ? [10, 18, 4, 18, 10] : [10, 40, 10]));
    const made = shoreOutlines({ w: 60, h: 60, rows });
    expect(made).toHaveLength(1);
    const xs = made[0]!.map((p) => p[0]);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([48, 192]);
    expect(shoreLines({ w: 60, h: 60, rows })[0]).toMatchObject({ id: 'water-1', kind: 'water', closed: true });
  });
});

test('ground of a tile or more inside the water is refused, not shut in silence', () => {
  const rows = Array.from({ length: 60 }, (_, y) => (y < 4 || y >= 56 ? [60] : y >= 20 && y < 40 ? [4, 16, 20, 16, 4] : [4, 52, 4]));
  expect(() => shoreOutlines({ w: 60, h: 60, rows })).toThrow('dry ground');
});

describe('a sole in the drawn water', () => {
  test('goes no further in than the bar, anywhere she can walk to; without the edge she stood in the river', () => {
    const over = now.filter((p) => soleDepth(p) > WET_MAX);
    expect(over.map((p) => `${p}: ${soleDepth(p).toFixed(1)}`)).toEqual([]);
    expect([field.width, field.height]).toEqual([alpha.w, alpha.h]);
    expect(now.filter(([x, y]) => depth(x - ART_PX, y + SOLE_DRAWN - TOP, shipped) > WET_MAX)).toEqual([]);
    expect(Math.max(...was.map(soleDepth))).toBeGreaterThan(40);
  }, 60_000);

  test('nor does a held walk take her there, from any bank', () => {
    const starts = now.filter(([x, y]) => (x / 8) % 2 === 0 && (y / 8) % 2 === 0 && depth(x - ART_PX, y + SOLE_DRAWN - TOP + 24) + depth(x - ART_PX + 24, y + SOLE_DRAWN - TOP) + depth(x - ART_PX - 24, y + SOLE_DRAWN - TOP) + depth(x - ART_PX, y + SOLE_DRAWN - TOP - 24) > 0);
    expect(starts.length).toBeGreaterThan(100);
    const bad: string[] = [];
    const made = new Walker() as unknown as { outline: unknown; learn(d: readonly Disc[]): void };
    made.learn(discs);
    for (const start of starts) for (const dir of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const) {
      const w = new Walker();
      (w as unknown as { outline: unknown }).outline = made.outline;
      [w.x, w.y] = start;
      for (let f = 0; f < 60; f++) w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, discs);
      const d = soleDepth([w.x, w.y]);
      if (d > WET_MAX) bad.push(`${start} ${dir}: ${d.toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
});

describe('what stays in reach', () => {
  test('every person, find, slot and prop beside a tile she reached before still is, and the bridge gives up its two south tiles', () => {
    const [a, c] = [tilesOf(was), tilesOf(now)];
    expect([...a].filter((t) => !c.has(t)).sort()).toEqual(['8,12', '9,12']);
    const things: [string, number, number, number, number][] = [
      ...Object.entries(b.instances).map(([id, i]) => [id, i.x, i.y, 1, 1] as [string, number, number, number, number]),
      ...Object.keys(b.npcs).flatMap((id) => { const t = npcTile(b, id); return t ? [[id, t[0], t[1], 1, 1] as [string, number, number, number, number]] : []; }),
      ...b.map.slots.map((s) => [s.id, s.x, s.y, s.w, s.h] as [string, number, number, number, number]),
    ];
    const beside = (tiles: Set<string>, [, x, y, w, h]: (typeof things)[number]): boolean => {
      for (let i = x - 1; i <= x + w; i++) for (let j = y - 1; j <= y + h; j++) if (tiles.has(`${i},${j}`)) return true;
      return false;
    };
    const had = things.filter((t) => beside(a, t));
    expect(had.length).toBeGreaterThan(150);
    expect(had.filter((t) => !beside(c, t)).map((t) => t[0])).toEqual([]);
  });

  test("water faced from a bank is still faced, but from the bridge's two south tiles", () => {
    const faces = (tiles: Set<string>): string[] => [...tiles].flatMap((t) => {
      const [x, y] = t.split(',').map(Number) as P;
      return ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([dx, dy]) => b.map.ground[y + dy]?.[x + dx] === '~').map(([dx, dy]) => `${t}>${x + dx},${y + dy}`);
    });
    const kept = new Set(faces(tilesOf(now)));
    const lost = faces(tilesOf(was)).filter((f) => !kept.has(f));
    expect(lost.sort()).toEqual(['8,12>8,13', '9,12>9,13']);
  });

  test('the bridge is crossed both ways by a held walk from the path, and never left over its south side', () => {
    for (const [dir, x0, goal] of [[1, 5, 11], [-1, 11, 6]] as const) for (let y = 400; y <= 440; y += 4) {
      const w = new Walker();
      [w.x, w.y] = [x0 * ART_PX + 32, y + PAINTED_TOP_ROWS * ART_PX];
      let f = 0;
      for (; f < 300 && (w.x - goal * ART_PX) * dir < 0; f++) w.frame([dir, 0], 1000 / 60, LIGHT_STEP_MS, open, discs);
      expect(f, `from ${y}, ${dir > 0 ? 'east' : 'west'}: at ${w.x.toFixed(0)},${w.y.toFixed(0)}`).toBeLessThan(300);
      // turn south in the middle of the deck: the parapet holds her
      [w.x, w.y] = [8 * ART_PX + 64, (6 + PAINTED_TOP_ROWS) * ART_PX + 12];
      for (f = 0; f < 120; f++) w.frame([0, 1], 1000 / 60, LIGHT_STEP_MS, open, discs);
      expect(w.y + SOLE_DRAWN - TOP).toBeLessThan(400);
    }
  });

  /** the game's own ground: a tile's edge is not crossed where the land steps up or down */
  const onFoot: Open = (x, y, from) => land(x, y, from) && (Math.abs(x - from[0]) + Math.abs(y - from[1]) !== 1 || stepRuleFor(b)(from[0], from[1], x, y));
  const stepped: Open = (x, y, from) => ground.open(onFoot, x, y, from);

  /** the keys that point at the bridge, held from these tiles' middles and 10 px beside them */
  test.each([
    ['the west bank’s waking place', [6, 7], [1, -1]],
    ['the north meadow’s waking place', [5, 3], [1, 1]],
    ['the west bank two tiles further down', [6, 8], [1, -1]],
    ['the path on the west bank', [6, 6], [1, 0]],
    ['the path on the town side', [11, 6], [-1, 0]],
    ['the town’s bank above it', [11, 4], [-1, 1]],
    ['the bank beside the bridge’s north-east end', [10, 5], [-1, 1]],
    ['the town’s bank below it', [11, 7], [-1, -1]],
    ['the town’s bank two tiles further down', [11, 8], [-1, -1]],
    ['the west bank above it', [6, 4], [1, 1]],
  ] as const)('from %s %j, holding %j brings her over the bridge', (_place, [tx, ty], dir) => {
    for (const [dx, dy] of [[0, 0], [-10, 0], [10, 0], [0, -10], [0, 10]] as const) {
      const [x, y] = [tx * ART_PX + 32 + dx, (ty + PAINTED_TOP_ROWS) * ART_PX + 32 + dy];
      if (!boxFree(x, y, open, discs)) {
        expect([dx, dy], 'the middle itself is free').not.toEqual([0, 0]);
        continue;
      }
      const w = new Walker();
      [w.x, w.y] = [x, y];
      const goal = dir[0] > 0 ? 10 * ART_PX + 32 : 7 * ART_PX;
      let f = 0;
      for (; f < 420 && (w.x - goal) * dir[0] < 0; f++) w.frame([dir[0], dir[1]], 1000 / 60, LIGHT_STEP_MS, stepped, discs);
      expect(f, `from ${x},${y}: at ${w.x.toFixed(0)},${w.y.toFixed(0)}`).toBeLessThan(420);
    }
  });

  // the starts painted-blocks.test.ts leaves unjudged at the south parapet (its AT_THE_RIVER), as drawn feet
  test.each([[399, 396], [541, 372]])('nobody is trapped at the bridge: from feet at %i,%i a held direction walks out to open ground', (fx, fy) => {
    const [x, y] = [fx + ART_PX, fy - FOOT_DRAWN + TOP];
    expect(boxFree(x, y, open, discs)).toBe(true);
    const out = ([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const).filter((dir) => {
      const w = new Walker();
      [w.x, w.y] = [x, y];
      for (let f = 0; f < 240; f++) {
        w.frame([dir[0], dir[1]], 1000 / 60, LIGHT_STEP_MS, open, discs);
        // open ground: two tiles off, with half a tile free to every side
        if (Math.hypot(w.x - x, w.y - y) >= 2 * ART_PX && [[32, 0], [-32, 0], [0, 32], [0, -32]].every(([dx, dy]) => boxFree(w.x + dx!, w.y + dy!, open, discs))) return true;
      }
      return false;
    });
    expect(out.length).toBeGreaterThan(1);
  });

  test('a save on a tile whose middle the edge takes is set down beside it, at most two steps off', () => {
    const middle = (t: string): P => t.split(',').map((n) => Number(n) * ART_PX + ART_PX / 2) as P;
    const added = trunkDiscsOf(blockFeet({ ...blocks, lines: blocks.lines.filter((l) => isShore(l) || l.kind === 'parapet') }), 1, 1 + PAINTED_TOP_ROWS);
    const pools = closedRings({ ...blocks, lines: blocks.lines.filter(isShore) });
    const water = [...tilesOf(was)].filter((t) => {
      const [x, y] = middle(t);
      return boxFree(x, y, land, before) && (pools.some((r) => insidePolygon(x - ART_PX, y + FOOT_DRAWN - TOP, r)) || added.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS));
    });
    expect(water.length).toBeGreaterThan(5);
    for (const t of water) {
      const from = t.split(',').map(Number) as P;
      const to = stepOutTile(from, land, discs, shut);
      expect(to, t).toBeDefined();
      expect(Math.abs(to![0] - from[0]) + Math.abs(to![1] - from[1]), t).toBeLessThanOrEqual(2);
      expect(soleDepth([to![0] * ART_PX + 32, to![1] * ART_PX + 32]), t).toBeLessThanOrEqual(WET_MAX);
    }
  });
});

test('the edge is made of round feet, never of the face kind the box slides along', () => {
  expect(blockFeet(blocks).every(([, , r]) => r !== FACE_DISC_RADIUS)).toBe(true);
});

test('nobody is drawn behind the water: its edge gives no row to stand behind, a parapet does', () => {
  const kind = (k: string): Disc[] => landDiscs(1, 1 + PAINTED_TOP_ROWS)({ ...blocks, lines: blocks.lines.filter((l) => l.kind === k) });
  const behind = (feet: Disc[]): number => feet.filter((d) => behindTrunk(d.x, d.y - 16, feet, 14, FOOT_DRAWN, SOLE_DRAWN) < Infinity).length;
  expect(behind(kind('water'))).toBe(0);
  expect(behind(kind('parapet'))).toBeGreaterThan(50);
});
