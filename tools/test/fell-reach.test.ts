/**
 * The axe meets the trunk (decisions/2026-12-24-axe-meets-the-trunk.md): from the side the drawn figure stands nearer to the tree it fells by its race's own
 * `FELL_NEARER`, and in its blow the blade lies on the trunk's wood. Read from the pictures as the painted land draws them: the figure at its feet in the middle of
 * the next tile, the axe on its grip in the hand's mark, the oak on its own tile. The work shows the clip's first second (one unit), so only those frames count.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Kit } from '@game/schema';
import { describe, expect, test } from 'vitest';
import { FELL_NEARER, workStand } from '../../game/src/clips';
import { BODY_ART_PX, GROUND_FIND, feetBelowAnchor } from '../../game/src/contact';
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

/** The px of iron on the wood in each frame of the first second, the figure on the next tile to the right and drawn `along` nearer and `up` higher. */
function onWood(name: string, [along, up]: readonly [number, number]): number[] {
  const s = sprites[name]!;
  const clip = s.clip!;
  const { grip } = sprites[AXE]!;
  const body = scaleOf(name) * ((clip.fit_permille ?? 1000) / 1000);
  const tool = scaleOf(AXE) * ((overlay[AXE]!.ground_permille ?? 1000) / 1000);
  const png = readPng(join(KIT, s.file));
  let bottom = -1;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (png.data[(y * png.width + x) * 4 + 3]! > 0) bottom = y;
  const foot = clip.anchor[1] - feetBelowAnchor(bottom, clip.anchor[1]) * (1 / BODY_ART_PX - 1);
  const out: number[] = [];
  for (let f = 0; f * clip.frame_ms < 1000; f++) {
    const [hx, hy] = clip.hand![f]!;
    const gx = 1.5 * T - along + (hx - s.w / 2) * body;
    const gy = T - up + (hy - foot) * body;
    const turn = ((clip.hand_tool![f]![0] - grip!.rest_deg) * Math.PI) / 180;
    const hit = new Set<string>();
    for (const [x, y] of iron) {
      const dx = (x + 0.5 - grip!.point[0]) * tool;
      const dy = (y + 0.5 - grip!.point[1]) * tool;
      const at = cell(gx + dx * Math.cos(turn) - dy * Math.sin(turn), gy + dx * Math.sin(turn) + dy * Math.cos(turn));
      if (wood.has(at)) hit.add(at);
    }
    out.push(hit.size);
  }
  return out;
}

/** art px of iron that must lie on the wood in the blow, and that never may: the axe would stand in the trunk's middle */
const MEETS = 12;
const BURIED = 90;

describe('the axe meets the trunk from the side', () => {
  test('the oak is read at its cut height', () => {
    const png = readPng(join(KIT, oak.file));
    expect(opaqueHeight(png, oak.w, oak.h, 1, 1) * scaleOf(OAK) * 4).toBeCloseTo(104, 0);
    expect(wood.size).toBeGreaterThan(200);
  });
  test('every race that holds its axe has a measure, and no other', () =>
    expect(fells.map(([, s]) => s.clip!.race).sort()).toEqual(Object.keys(FELL_NEARER).sort()));
  for (const [name, s] of fells) {
    test(`${name}: from its own place the blade misses, nearer it meets the wood`, () => {
      const blow = BLOW[s.clip!.race]!;
      const far = onWood(name, [0, 0]);
      const near = onWood(name, FELL_NEARER[s.clip!.race]!);
      expect(blow.map((f) => far[f])).toEqual(blow.map(() => 0));
      for (const f of blow) {
        expect(near[f], `frame ${f}: ${near.join(' ')}`).toBeGreaterThanOrEqual(MEETS);
        expect(near[f], `frame ${f}: ${near.join(' ')}`).toBeLessThanOrEqual(BURIED);
      }
    });
  }
  test('a step in the row and up the screen, mirrored; none from above, below, or at other work', () => {
    const [along, up] = FELL_NEARER['core/elf']!;
    expect(workStand('fell', 'core/elf', 'left')).toEqual([-along, -up]);
    expect(workStand('fell', 'core/elf', 'right')).toEqual([along, -up]);
    for (const dir of ['up', 'down'] as const) expect(workStand('fell', 'core/elf', dir)).toEqual([0, 0]);
    expect(workStand('mine', 'core/elf', 'left')).toEqual([0, 0]);
    expect(workStand('fell', 'core/human', 'left')).toEqual([0, 0]);
  });
});
