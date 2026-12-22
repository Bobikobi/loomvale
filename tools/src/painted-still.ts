/**
 * The still water of a painted land grown to its painted shore: the field and the depth ramp made again from the land's own tiles.
 *
 *   tsx tools/src/painted-still.ts <scene dir> <out dir>     writes tiles/still-field.png and tiles/still-ramp.png (the brightness and the seam band's tone stay as they are)
 *
 * The bed the first bake read is not in the store, so the stored field's own alpha stands for it, and what stands in the water keeps its footprint (a wet texel at distance 0). The ramp keeps every
 * value it has and hands the new water its nearest neighbour's, so the depth that was agreed on does not move.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { fieldPixels, waterFieldOf } from '../../game/src/waterfield';
import { growToShore } from '../../game/src/waterseam';
import type { StreamUnitMeta } from '../../game/src/painted-stream';
import { readLayer } from './painted-plate';

/** scene pixels to a texel of the field */
const TEXEL = 4;
/** texels a new piece of water looks for its neighbour's depth: the growth's own reach */
const REACH = 10;

/** The ground picture alone, whole, as RGBA. */
export async function groundOf(dir: string, units: readonly StreamUnitMeta[], width: number, height: number): Promise<Uint8ClampedArray> {
  const out = new Uint8ClampedArray(width * height * 4);
  for (const u of units) {
    const img = await readLayer(async (f) => readFileSync(join(dir, f)), u.layers.find((l) => l.name === 'ground')!);
    for (let y = 0; y < u.h; y++) out.set(img.data.subarray(y * u.w * 4, (y + 1) * u.w * 4), ((u.y + y) * width + u.x) * 4);
  }
  return out;
}

const png = (rgba: Uint8ClampedArray, w: number, h: number): Buffer => {
  const p = new PNG({ width: w, height: h });
  p.data = Buffer.from(rgba);
  return PNG.sync.write(p, { deflateLevel: 9 });
};

export interface Pixels {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** The stored field and ramp with the water grown to the shore the ground picture (`plate`, RGBA, `sw` x `sh`) paints. */
export function regrow(old: Pixels, ramp: Pixels, plate: Uint8ClampedArray, sw: number, sh: number): { added: number; field: Uint8ClampedArray; ramp: Uint8ClampedArray } {
  const mask = new Uint8Array(sw * sh);
  const stands = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (Math.min(old.height - 1, Math.floor(y / TEXEL)) * old.width + Math.min(old.width - 1, Math.floor(x / TEXEL))) * 4;
      if (old.data[i + 3]! < 128) continue;
      mask[y * sw + x] = 1;
      if (old.data[i + 2] === 0) stands[y * sw + x] = 1;
    }
  }
  const added = growToShore(mask, plate, sw, sh);
  const f = waterFieldOf(mask, sw, sh, TEXEL, [{ x0: 0, y0: 0, w: sw, h: sh, opaque: stands }]);
  const deep = new Uint8ClampedArray(ramp.data);
  const wetAt = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < f.w && y < f.h && ramp.data[(y * f.w + x) * 4 + 3]! >= 128;
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x;
      if (!f.water[i] || wetAt(x, y)) continue;
      let best = Infinity;
      let from = -1;
      for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH; dx <= REACH; dx++) if (dx * dx + dy * dy < best && wetAt(x + dx, y + dy)) { best = dx * dx + dy * dy; from = (y + dy) * f.w + x + dx; }
      for (let c = 0; c < 2; c++) deep[i * 4 + c] = from < 0 ? 0 : ramp.data[from * 4 + c]!;
      deep[i * 4 + 3] = 255;
    }
  }
  return { added, field: fieldPixels(f), ramp: deep };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, out] = process.argv.slice(2);
  if (!src || !out) {
    console.error('usage: tsx tools/src/painted-still.ts <scene dir> <out dir>');
    process.exit(2);
  }
  const dir = resolve(src);
  const scene = JSON.parse(readFileSync(join(dir, 'scene.json'), 'utf8')) as { width: number; height: number };
  const index = JSON.parse(readFileSync(join(dir, 'tiles', 'index.json'), 'utf8')) as { units: StreamUnitMeta[] };
  const read = (k: string): PNG => PNG.sync.read(readFileSync(join(dir, 'tiles', `still-${k}.png`)));
  const field = read('field');
  const ramp = read('ramp');
  const r = regrow(field, ramp, await groundOf(dir, index.units, scene.width, scene.height), scene.width, scene.height);
  mkdirSync(join(resolve(out), 'tiles'), { recursive: true });
  writeFileSync(join(resolve(out), 'tiles', 'still-field.png'), png(r.field, field.width, field.height));
  writeFileSync(join(resolve(out), 'tiles', 'still-ramp.png'), png(r.ramp, ramp.width, ramp.height));
  console.log(`${r.added} scene pixels of painted shallows joined the water`);
}
