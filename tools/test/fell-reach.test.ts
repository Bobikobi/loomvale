/**
 * The axe meets the trunk (decisions/2026-12-24-axe-meets-the-trunk.md): from the side the drawn figure stands nearer to the tree it fells by its race's own
 * `FELL_NEARER`, and in its blow at least half of the blade's width lies on the trunk's wood, the head short of the trunk's middle. Read from the pictures as the painted land draws them: the figure at its feet beside
 * the tree, the axe on its grip in the hand's mark, the oak on its own tile. The work shows the clip's first second (one unit), so only those frames count.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Kit } from '@game/schema';
import { describe, expect, test } from 'vitest';
import { FELL_NEARER, FELL_TREE, NEARER_PX_S, workStand } from '../../game/src/clips';
import { BODY_ART_PX, GROUND_FIND, feetBelowAnchor } from '../../game/src/contact';
import { LIFT_SHIFT, liftShift } from '../../game/src/work-walk';
import { buildCast, opaqueHeight } from '../src/kit/cast-scale';
import { REPO_ROOT } from '../src/load';
import { readPng } from '../src/pngcache';

const KIT = join(REPO_ROOT, 'content', 'kit', 'core');
const sprites = (JSON.parse(readFileSync(join(KIT, 'kit.json'), 'utf8')) as { kit: Kit }).kit.sprites;
const T = 16;
const AXE = 'items/axe';
const OAK = 'props/tree_oak';
const fells = Object.entries(sprites).filter(([, s]) => s.clip?.verb === 'fell' && s.clip.view === 'left' && s.clip.hand_tool);
const { overlay } = buildCast(Object.fromEntries([AXE, OAK, GROUND_FIND.source, ...fells.map(([n]) => n)].map((name) => {
  const s = sprites[name]!;
  return [name, { url: s.file, w: s.w, h: s.h, density: s.density ?? 1, cols: s.cols, frames: s.frames ?? 1 }];
})), KIT);
const scaleOf = (name: string): number => 1 / overlay[name]!.density;

type Point = [x: number, y: number];
/** The first frame's drawn px of a picture that `keep` takes, by sheet px. */
function pixels(name: string, keep: (x: number, y: number, r: number, g: number, b: number) => boolean): Point[] {
  const s = sprites[name]!;
  const png = readPng(join(KIT, s.file));
  const out: Point[] = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const i = (y * png.width + x) * 4;
    if (png.data[i + 3]! > 0 && keep(x, y, png.data[i]!, png.data[i + 1]!, png.data[i + 2]!)) out.push([x, y]);
  }
  return out;
}

const cell = (x: number, y: number): string => `${Math.floor(x * 4)},${Math.floor(y * 4)}`;
/** the oak's wood below its crown, by the world's art px, the tree on tile (0, 0): brown, in the lowest third */
const oak = sprites[OAK]!;
const wood = new Set(pixels(OAK, (_, y, r, g) => y > oak.h * 0.66 && r > g).map(([x, y]) =>
  cell(T / 2 + (x + 0.5 - oak.w / 2) * scaleOf(OAK), T + (y + 0.5 - oak.h) * scaleOf(OAK))));
/** the axe's iron: everything left of its shaft */
const iron = pixels(AXE, (x) => x < 34);

/** The pictures of each race's blow: the swing at its lowest reach, before the body draws back. A swing that passes before the crown is no blow. Named by eye from the clip. */
const BLOW: Readonly<Record<string, readonly number[]>> = { 'core/elf': [20, 21], 'core/skeleton': [29, 30] };

/** the px of iron on the wood, the share of the blade's width whose px lie mostly on it, and how far the head's tip is short of the trunk's middle (art px) */
interface Lies {
  onWood: number;
  width: number;
  short: number;
}
/** the trunk stands in its tile's middle, in art px */
const MIDDLE = (T / 2) * 4;

/** Where the iron lies in each frame of the first second and how much of it is on the wood, the figure on the next tile to the right (facing left) or to the left, drawn `along` nearer and `up` higher. The oak never stands mirrored (plantlook.ts), the figure and its axe do. */
function axeAt(name: string, [along, up]: readonly [number, number], facing: 'left' | 'right' = 'left'): Lies[] {
  const s = sprites[name]!;
  const clip = s.clip!;
  const { grip } = sprites[AXE]!;
  const body = scaleOf(name) * ((clip.fit_permille ?? 1000) / 1000);
  const tool = scaleOf(AXE) * ((overlay[AXE]!.ground_permille ?? 1000) / 1000);
  const png = readPng(join(KIT, s.file));
  let bottom = -1;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (png.data[(y * png.width + x) * 4 + 3]! > 0) bottom = y;
  const foot = clip.anchor[1] - feetBelowAnchor(bottom, clip.anchor[1]) * (1 / BODY_ART_PX - 1);
  const out: Lies[] = [];
  for (let f = 0; f * clip.frame_ms < 1000; f++) {
    const [hx, hy] = clip.hand![f]!;
    const gx = 1.5 * T - along + (hx - s.w / 2) * body;
    const gy = T - up + (hy - foot) * body;
    const turn = ((clip.hand_tool![f]![0] - grip!.rest_deg) * Math.PI) / 180;
    const all = new Set<string>();
    for (const [px, py] of iron) {
      const dx = (px + 0.5 - grip!.point[0]) * tool;
      const dy = (py + 0.5 - grip!.point[1]) * tool;
      const x = gx + dx * Math.cos(turn) - dy * Math.sin(turn);
      const at = cell(facing === 'left' ? x : T - x, gy + dx * Math.sin(turn) + dy * Math.cos(turn));
      all.add(at);
    }
    const columns = new Map<number, number[]>();
    for (const at of all) {
      const col = Number(at.split(',')[0]);
      columns.set(col, [...(columns.get(col) ?? []), wood.has(at) ? 1 : 0]);
    }
    const covered = [...columns.values()].filter((c) => c.reduce((a, b) => a + b, 0) * 2 >= c.length).length;
    const cols = [...columns.keys()];
    out.push({ onWood: [...all].filter((at) => wood.has(at)).length, width: covered / columns.size, short: facing === 'left' ? Math.min(...cols) - MIDDLE : MIDDLE - 1 - Math.max(...cols) });
  }
  return out;
}

/** art px of iron that must lie on the wood in every picture of the blow */
const MEETS = 20;
/** The picture in which the blow is seen to land, and the share of the blade's width that lies on bark in it. */
const LANDS: Readonly<Record<string, number>> = { 'core/elf': 20, 'core/skeleton': 30 };
const WIDTH = 0.5;

describe('the axe meets the trunk from the side', () => {
  test('the oak is read at its cut height', () => {
    const png = readPng(join(KIT, oak.file));
    expect(opaqueHeight(png, oak.w, oak.h, 1, 1) * scaleOf(OAK) * 4).toBeCloseTo(104, 0);
    expect(wood.size).toBeGreaterThan(200);
  });
  test('every race that holds its axe has a measure, and no other', () =>
    expect(fells.map(([, s]) => s.clip!.race).sort()).toEqual(Object.keys(FELL_NEARER).sort()));
  for (const [name, s] of fells) for (const facing of ['left', 'right'] as const) {
    test(`${name}, facing ${facing}: from the tile's middle the blade misses, from its own spot it meets the wood`, () => {
      const blow = BLOW[s.clip!.race]!;
      const far = axeAt(name, [0, 0], facing);
      const near = axeAt(name, FELL_NEARER[s.clip!.race]!, facing);
      expect(blow.map((f) => far[f]!.onWood)).toEqual(blow.map(() => 0));
      for (const f of blow) {
        expect(near[f]!.onWood, `frame ${f}`).toBeGreaterThanOrEqual(MEETS);
        expect(near[f]!.short, `frame ${f}: the head passes the trunk's middle`).toBeGreaterThanOrEqual(0);
      }
      expect(near[LANDS[s.clip!.race]!]!.width).toBeGreaterThanOrEqual(WIDTH);
    });
    test(`${name}, facing ${facing}: what the walk leaves to the first lift is done before the first blow, from any corner of its tile`, () => {
      const beside = facing === 'left' ? T : -T;
      const ways = [-T / 2, T / 2].flatMap((x) => [-T / 2, T / 2].map((y) => Math.hypot(...liftShift(workStand(FELL_TREE, s.clip!.race, facing, [beside + x, y])))));
      expect(Math.max(...ways)).toBeCloseTo(LIFT_SHIFT);
      expect((Math.max(...ways) / NEARER_PX_S) * 1000).toBeLessThan(BLOW[s.clip!.race]![0]! * s.clip!.frame_ms);
    });
  }
  test('wherever in the tile the body stands, the figure is drawn on the one spot', () => {
    const [along, up] = FELL_NEARER['core/elf']!;
    for (const [x, y] of [[16, 0], [11.5, 0], [23, -7], [18.25, 8]] as const) {
      const right = workStand(FELL_TREE, 'core/elf', 'left', [x, y]);
      expect([x + right[0], y + right[1]]).toEqual([16 - along, -up]);
      const left = workStand(FELL_TREE, 'core/elf', 'right', [-x, y]);
      expect([-x + left[0], y + left[1]]).toEqual([along - 16, -up]);
    }
  });
  test('no step from the tile above or below, at a fallen log, at other work, or for a race with no measure', () => {
    for (const dir of ['up', 'down'] as const) expect(workStand(FELL_TREE, 'core/elf', dir, [0, 16])).toEqual([0, 0]);
    expect(workStand(FELL_TREE, 'core/elf', 'left', [16, 16])).toEqual([0, 0]);
    expect(workStand('core/base-kit:props/log_fallen', 'core/elf', 'left', [16, 0])).toEqual([0, 0]);
    expect(workStand(undefined, 'core/elf', 'left', [16, 0])).toEqual([0, 0]);
    expect(workStand(FELL_TREE, 'core/human', 'left', [16, 0])).toEqual([0, 0]);
    expect(FELL_TREE.endsWith(OAK)).toBe(true);
  });
});
