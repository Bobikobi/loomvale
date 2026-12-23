import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Sun } from '../../src/cast';
import { HER_SHADOW } from '../../src/her-shadow';
import type { CasterRaster, HerShade } from '../../src/pool-casters';
import { readPng } from '../../../tools/src/pngcache';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const KIT = join(ROOT, 'content/kit/core');

/** A drawn body as `herShade` reads it: its outline on the land's art grid. */
export interface ShadeBody {
  name: string;
  r: Pick<CasterRaster, 'x' | 'y' | 'w' | 'h' | 'count' | 'lying'>;
  mask: Uint8Array;
}

/** A cut of a sheet as an outline, `scale` texels to the sheet's pixel, each texel read at its centre (opaque at 128 and up, as `rasterCaster`), with the spare row and column a raster has. */
function cut(name: string, file: string, sx: number, sy: number, w: number, h: number, scale = 1): ShadeBody | undefined {
  const png = readPng(file);
  const [mw, mh] = [Math.ceil(w * scale) + 1, Math.ceil(h * scale) + 1];
  const mask = new Uint8Array(mw * mh);
  let count = 0;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const [px, py] = [Math.floor((x + 0.5) / scale), Math.floor((y + 0.5) / scale)];
      if (px >= w || py >= h || png.data[((sy + py) * png.width + sx + px) * 4 + 3]! < 128) continue;
      mask[y * mw + x] = 1;
      count++;
    }
  }
  return count ? { name, r: { x: 700, y: 400, w: mw, h: mh, count, lying: false }, mask } : undefined;
}

/** Her drawn frames (both walks, every side), a figure's cell being 128 px and four thirds of a texel to the pixel. */
export function herBodies(): ShadeBody[] {
  const out: (ShadeBody | undefined)[] = [];
  for (const f of readdirSync(join(KIT, 'chars')).filter((f) => /^human_(slow_walk|reed-walker)_[a-z]+\.png$/.test(f)).sort()) {
    const file = join(KIT, 'chars', f);
    const { width, height } = readPng(file);
    const cell = Math.min(128, height);
    for (let y = 0; y + cell <= height; y += cell) for (let x = 0; x + cell <= width; x += cell) out.push(cut(`${f} ${x / cell},${y / cell}`, file, x, y, cell, cell, 0.75));
  }
  return out.filter((b) => b !== undefined);
}

/** What stands in the woods and at the camp: every tree of the valley's woods, its cut bushes, reeds and rubble, and the kit's props. */
export function pieceBodies(): ShadeBody[] {
  const out: (ShadeBody | undefined)[] = [];
  const land = (name: string) => join(ROOT, 'game/painted', `valley-v1.${name}`);
  const woods = JSON.parse(readFileSync(land('woods.json'), 'utf8')) as { trees: { id: string; sx: number; sy: number; w: number; h: number }[] };
  for (const t of woods.trees) out.push(cut(`tree ${t.id}`, land('woods.png'), t.sx, t.sy, t.w, t.h));
  const cuts = JSON.parse(readFileSync(land('cuts.json'), 'utf8')) as { pieces: { id: string; sx: number; sy: number; w: number; h: number }[] };
  for (const p of cuts.pieces) out.push(cut(p.id, land('cuts.png'), p.sx, p.sy, p.w, p.h));
  for (const f of readdirSync(join(KIT, 'props')).filter((f) => f.endsWith('.png') && !/_[ne]\.png$/.test(f)).sort()) {
    const file = join(KIT, 'props', f);
    const { width, height } = readPng(file);
    if (width <= 160 && height <= 160) out.push(cut(f, file, 0, 0, width, height));
  }
  return out.filter((b) => b !== undefined);
}

/** A night light's sun from sixteenth `k` of a turn, as herSuns makes it. */
export function nightSun(k: number, length: number, alpha: number, soft = true): Sun {
  const turn = k * ((2 * Math.PI) / 16);
  return { up: true, sx: Math.round(Math.cos(turn) * length * 1000) / 1000, sy: Math.round(Math.sin(turn) * length * 1000) / 1000, length, alpha, thick: HER_SHADOW.depth, soft };
}

/** Every length herSuns gives (her table's tenths, a lamp's longer throws) and the ends past it. */
export const LENGTHS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.6, 2.3] as const;
export const ALPHAS = [1, 0.75, 0.5, 0.25] as const;

/** The first thing two shades differ in, or '' when they are the same to the byte, rectangle included. */
export function differs(a: HerShade | undefined, b: HerShade | undefined): string {
  if (!a || !b) return !a === !b ? '' : `one is missing: ${a ? 'the second' : 'the first'}`;
  for (const k of ['x', 'y', 'w', 'h'] as const) if (a[k] !== b[k]) return `${k} ${a[k]} and ${b[k]}`;
  if (a.s.length !== b.s.length) return `length ${a.s.length} and ${b.s.length}`;
  const i = a.s.findIndex((v, q) => v !== b.s[q]);
  return i < 0 ? '' : `texel ${i % a.w},${Math.floor(i / a.w)}: ${a.s[i]} and ${b.s[i]}`;
}
