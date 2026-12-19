/**
 * Where a painted land's walls are: reads its walls pictures and writes the rectangles the game draws them and their shade in (game/src/wall-rects.ts), `game/painted/<scene>.walls.json`,
 * the ground pictures that have no see-through pixel (they are drawn without blending),
 * and the walls' alpha as run lengths for the test that holds the two together, `game/test/fixtures/valley-walls-alpha.json`.
 *
 *   pnpm painted:walls
 *
 * Run it when the land's walls are painted anew (wall-rects.test.ts then fails on the pictures' sha256). Needs Python with Pillow, as painted-plate.ts does, to decode a WebP.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PaintedScene } from '../../game/src/painted';
import { type PxRect, SHADE_REACH, type WallRects } from '../../game/src/wall-rects';
import { REPO_ROOT } from './load';
import { readLayer } from './painted-plate';
import { openPaintedScene } from './painted-store';

const SCENE = 'valley-v1';
/** the pixels a cut must take off to be worth one more quad for the walls and one for their shade */
export const CUT_WORTH_PX = 3000;
/** the most rectangles a unit is cut into */
export const MAX_RECTS = 12;

export interface Mask {
  w: number;
  h: number;
  /** 1 where the mask is set, rows from the top */
  px: Uint8Array;
}

/** Every pixel within `r` px of a set one, across and down. */
export function grow(m: Mask, r: number): Mask {
  const pass = (from: Uint8Array, dx: number, dy: number): Uint8Array => {
    const to = new Uint8Array(m.w * m.h);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (!from[y * m.w + x]) continue;
      for (let k = -r; k <= r; k++) {
        const px = x + k * dx;
        const py = y + k * dy;
        if (px >= 0 && py >= 0 && px < m.w && py < m.h) to[py * m.w + px] = 1;
      }
    }
    return to;
  };
  return { w: m.w, h: m.h, px: pass(pass(m.px, 1, 0), 0, 1) };
}

/** The tight box of the set pixels inside `b`, or undefined when it holds none. */
export function tight(m: Mask, b: PxRect): PxRect | undefined {
  let [x0, y0, x1, y1] = [b.x + b.w, b.y + b.h, -1, -1];
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
    if (!m.px[y * m.w + x]) continue;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return x1 < 0 ? undefined : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const area = (r: PxRect | undefined): number => (r ? r.w * r.h : 0);

/** A box cut in two along the row or the column that takes the most off it, tried every 4 px, with what it takes off. */
function cut(m: Mask, b: PxRect): { gain: number; parts: PxRect[] } {
  let best: { gain: number; parts: PxRect[] } = { gain: 0, parts: [b] };
  const tryCut = (one: PxRect, two: PxRect): void => {
    const parts = [tight(m, one), tight(m, two)].filter((r): r is PxRect => !!r);
    const gain = area(b) - parts.reduce((a, r) => a + area(r), 0);
    if (gain > best.gain) best = { gain, parts };
  };
  for (let k = 4; k < b.w; k += 4) tryCut({ ...b, w: k }, { ...b, x: b.x + k, w: b.w - k });
  for (let k = 4; k < b.h; k += 4) tryCut({ ...b, h: k }, { ...b, y: b.y + k, h: b.h - k });
  return best;
}

/** The few rectangles inside `unit` that hold every set pixel of it, none over another: its tight box, the cut that takes off the most made again and again while it is worth a draw. */
export function rectsIn(m: Mask, unit: PxRect, max = MAX_RECTS, worth = CUT_WORTH_PX): PxRect[] {
  const first = tight(m, unit);
  if (!first) return [];
  const open = [{ rect: first, cut: cut(m, first) }];
  while (open.length < max) {
    const at = open.reduce((a, o, i) => (o.cut.gain > open[a]!.cut.gain ? i : a), 0);
    if (open[at]!.cut.gain < worth) break;
    open.splice(at, 1, ...open[at]!.cut.parts.map((rect) => ({ rect, cut: cut(m, rect) })));
  }
  return open.map((o) => o.rect).sort((a, b) => a.y - b.y || a.x - b.x);
}

async function main(): Promise<void> {
  const painted = join(REPO_ROOT, 'game', 'painted');
  const manifest = JSON.parse(readFileSync(join(painted, `${SCENE}.json`), 'utf8')) as { files: { path: string; sha256: string }[] };
  const read = openPaintedScene(SCENE);
  const scene = JSON.parse(Buffer.from(await read('scene.json')).toString('utf8')) as PaintedScene;
  if (!scene.tiles) throw new Error(`${SCENE} is not cut into units`);
  const wall: Mask = { w: scene.width, h: scene.height, px: new Uint8Array(scene.width * scene.height) };
  const plates: Record<string, string> = {};
  const solid: Record<string, string> = {};
  const shaOf = (file: string): string => {
    const sha = manifest.files.find((f) => f.path === file)?.sha256;
    if (!sha) throw new Error(`${file} is not in the manifest`);
    return sha;
  };
  for (const u of scene.tiles.units) {
    const ground = u.layers.find((l) => l.name === 'ground');
    if (ground) {
      const { data } = await readLayer(read, ground);
      let clear = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) clear++;
      if (clear) console.log(`${ground.file}: ${clear} see-through pixels, so it is drawn blended`);
      else solid[ground.file] = shaOf(ground.file);
    }
    const layer = u.layers.find((l) => l.name === 'walls');
    if (!layer) continue;
    plates[layer.file] = shaOf(layer.file);
    const png = await readLayer(read, layer);
    if (png.width !== u.w || png.height !== u.h) throw new Error(`${layer.file}: ${png.width} x ${png.height}, its unit is ${u.w} x ${u.h}`);
    for (let y = 0; y < u.h; y++) for (let x = 0; x < u.w; x++) if (png.data[(y * u.w + x) * 4 + 3]! > 0) wall.px[(u.y + y) * wall.w + u.x + x] = 1;
  }
  const near = grow(wall, SHADE_REACH);
  const units = scene.tiles.units.map(({ x, y, w, h }) => ({ x, y, w, h }));
  const rects = units.flatMap((u) => rectsIn(near, u)).map((r): [number, number, number, number] => [r.x, r.y, r.w, r.h]);
  const data: WallRects = { format: 1, scene: SCENE, plates, solid, rects };
  const lines = (rows: readonly unknown[], per: number): string => Array.from({ length: Math.ceil(rows.length / per) }, (_, i) => rows.slice(i * per, (i + 1) * per).map((r) => JSON.stringify(r)).join(',')).join(',\n');
  const { rects: _, ...head } = data;
  writeFileSync(join(painted, `${SCENE}.walls.json`), `${JSON.stringify(head).slice(0, -1)},"rects":[\n${lines(rects, 1)}\n]}\n`);
  const runs: [number, number, number][] = [];
  for (let y = 0; y < wall.h; y++) for (let x = 0; x < wall.w; x++) {
    if (!wall.px[y * wall.w + x]) continue;
    const from = x;
    while (x < wall.w && wall.px[y * wall.w + x]) x++;
    runs.push([from, y, x - from]);
  }
  const fixture = join(REPO_ROOT, 'game', 'test', 'fixtures', 'valley-walls-alpha.json');
  mkdirSync(dirname(fixture), { recursive: true });
  writeFileSync(fixture, `${JSON.stringify({ scene: SCENE, width: wall.w, height: wall.h, plates, units }).slice(0, -1)},"runs":[\n${lines(runs, 24)}\n]}\n`);
  const land = wall.w * wall.h;
  console.log(`${SCENE}: ${rects.length} rectangles, ${((100 * rects.reduce((a, r) => a + r[2] * r[3], 0)) / land).toFixed(1)}% of the land; wall ${((100 * wall.px.reduce((a, v) => a + v, 0)) / land).toFixed(2)}%`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  });
}
