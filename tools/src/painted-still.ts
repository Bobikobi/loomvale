/**
 * The still water of a painted land grown to its painted shore: the field and the depth ramp made again from the land's own tiles.
 *
 *   tsx tools/src/painted-still.ts <scene dir> <out dir> [top]     writes tiles/still-field.png, still-ramp.png and the still-tone-*.png it changes (the brightness stays as it is)
 *
 * The bed the first bake read is not in the store, so the stored field's own alpha stands for it, and what stands in the water keeps its footprint (a wet texel at distance 0). The ramp keeps every
 * value it has and hands the new water its nearest neighbour's, so the depth that was agreed on does not move; only a pool that joins a larger water takes that water's strength. The seam band's tone is let go toward the shore (waterseam.ts fadeTone),
 * from the scene row `top` down: the valley's is 430, so the river above its lake keeps the tone it has.
 * It runs on the first bake's tiles only: its own output is refused (GROWN: add the new field's sum when a land is grown).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { fieldPixels, labelComponents, waterFieldOf } from '../../game/src/waterfield';
import { fadeTone, growToShore, SHALLOWS } from '../../game/src/waterseam';
import type { StreamUnitMeta } from '../../game/src/painted-stream';
import { replaceFile } from './blob-store';
import { readLayer } from './painted-plate';

/** scene pixels to a texel of the field */
const TEXEL = 4;
/** texels a new piece of water looks for its neighbour's depth: as far as the water can grow */
const REACH = Math.ceil((2 * SHALLOWS.reach + SHALLOWS.wet.reach) / TEXEL);
/** the sha256 of a stored field that is this tool's own work: grown again it would creep further up the sand (5,513 scene px on the valley) and its tone would fade twice, so it is refused */
export const GROWN: readonly string[] = ['bb983a9d3d79e16b83b4aaf70adee2c29be290432a684f1692e0d6d4c9fa26e8', '7e4f58c821daf94b131897a53d0bed997c1fab52a56aabed6a7085718d7fe39c', 'dafc258946e3964eff68756fa44713dc9271d98fe6696b208a91c8cdc77ae76b'];
export const grownAlready = (file: Uint8Array): boolean => GROWN.includes(createHash('sha256').update(file).digest('hex'));

/** One picture per unit laid into the whole land, RGBA. A unit's file may be wider than the unit (the last column is padded), so a row is read at the file's own width. */
export async function wholeOf(units: readonly StreamUnitMeta[], width: number, height: number, read: (u: StreamUnitMeta) => Promise<Pixels> | Pixels): Promise<Uint8ClampedArray> {
  const out = new Uint8ClampedArray(width * height * 4);
  for (const u of units) {
    const img = await read(u);
    for (let y = 0; y < u.h; y++) out.set(img.data.subarray(y * img.width * 4, (y * img.width + u.w) * 4), ((u.y + y) * width + u.x) * 4);
  }
  return out;
}

/** The out folder may be a placed land, whose files are links into the machine's store: a new file takes the name. */
const writeNew = (path: string, buf: Uint8Array): void => replaceFile(path, (temp) => writeFileSync(temp, buf));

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

/**
 * Wood and stone among what the growth took for wet sand: a grey patch of at least `size` scene px (its median red at most `grey` over blue) with a dark drawn line (no channel over `line`) on `rim` or more
 * of its dry rim. Wet sand has no such line and lies browner. Marked in `stands` with 2: a thing that stands in the water, so the water beside it
 * does not take its light, and no water at all in a texel that is less than half water without it (regrow).
 */
export const WOOD = { size: 24, grey: 20, line: 84, rim: 0.4, blueOverRed: 30, greenOverRed: 6 } as const;
export function markWood(stands: Uint8Array, bed: Uint8Array, mask: Uint8Array, plate: Uint8ClampedArray, sw: number, sh: number): number {
  const over = (i: number): number => plate[i * 4]! - plate[i * 4 + 2]!;
  const sandy = (i: number): boolean => !!mask[i] && !bed[i] && -over(i) < WOOD.blueOverRed && plate[i * 4 + 1]! - plate[i * 4]! < WOOD.greenOverRed;
  const seen = new Uint8Array(sw * sh);
  let marked = 0;
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || !sandy(s)) continue;
    seen[s] = 1;
    const run = [s];
    let dry = 0;
    let line = 0;
    for (let k = 0; k < run.length; k++) {
      const x = run[k]! % sw;
      const y = (run[k]! - x) / sw;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (x + dx < 0 || x + dx >= sw || y + dy < 0 || y + dy >= sh) continue;
        const j = (y + dy) * sw + x + dx;
        if (!mask[j]) {
          dry++;
          if (Math.max(plate[j * 4]!, plate[j * 4 + 1]!, plate[j * 4 + 2]!) <= WOOD.line) line++;
        } else if (!seen[j] && sandy(j)) {
          seen[j] = 1;
          run.push(j);
        }
      }
    }
    if (run.length < WOOD.size || line < WOOD.rim * dry || !dry) continue;
    if (run.map(over).sort((a, b) => a - b)[run.length >> 1]! > WOOD.grey) continue;
    for (const i of run) stands[i] = 2;
    marked += run.length;
  }
  return marked;
}

/** The stored field and ramp with the water grown to the shore the ground picture (`plate`, RGBA, `sw` x `sh`) paints. */
export function regrow(old: Pixels, ramp: Pixels, plate: Uint8ClampedArray, sw: number, sh: number): { added: number; wood: number; field: Uint8ClampedArray; ramp: Uint8ClampedArray; water: Uint8Array } {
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
  const bed = mask.slice();
  const added = growToShore(mask, plate, sw, sh);
  const wood = markWood(stands, bed, mask, plate, sw, sh);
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
  // a pool the growth joined to a larger water is that water now: one body, one strength (G), the one most of its stored texels have
  const { label, count } = labelComponents(f.water, f.w, f.h);
  const votes = Array.from({ length: count + 1 }, () => new Map<number, number>());
  for (let i = 0; i < label.length; i++) if (label[i] && ramp.data[i * 4 + 3]! >= 128) votes[label[i]!]!.set(ramp.data[i * 4 + 1]!, (votes[label[i]!]!.get(ramp.data[i * 4 + 1]!) ?? 0) + 1);
  const strength = votes.map((v) => [...v].sort((a, b) => b[1] - a[1])[0]?.[0]);
  for (let i = 0; i < label.length; i++) if (label[i] && strength[label[i]!] !== undefined) deep[i * 4 + 1] = strength[label[i]!]!;
  // the distances are taken with the wood standing in the water, so no foam rings it as a bank; then the wood itself is let go: no water is drawn on it
  const drawn = f.water.slice();
  for (let i = 0; i < drawn.length; i++) {
    let wood = 0;
    let water = 0;
    for (let k = 0; k < TEXEL * TEXEL; k++) {
      const p = (Math.floor(i / f.w) * TEXEL + (k >> 2)) * sw + (i % f.w) * TEXEL + (k & 3);
      if (stands[p] === 2) wood++;
      else if (mask[p]) water++;
    }
    if (wood && water * 2 < TEXEL * TEXEL) drawn[i] = 0;
  }
  return { added, wood, field: fieldPixels({ ...f, water: drawn }), ramp: deep, water: f.water };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, out, from] = process.argv.slice(2);
  const top = Number(from ?? 0);
  if (!src || !out || !Number.isFinite(top)) {
    console.error('usage: tsx tools/src/painted-still.ts <scene dir> <out dir> [top: the scene row the tone is let go from]');
    process.exit(2);
  }
  const dir = resolve(src);
  const scene = JSON.parse(readFileSync(join(dir, 'scene.json'), 'utf8')) as { width: number; height: number };
  const index = JSON.parse(readFileSync(join(dir, 'tiles', 'index.json'), 'utf8')) as { units: StreamUnitMeta[]; still?: { tone?: string[] } };
  if (grownAlready(readFileSync(join(dir, 'tiles', 'still-field.png')))) {
    console.error('refused: this land\'s still water is grown to its shore already; run on the tiles of the first bake');
    process.exit(2);
  }
  const read = (k: string): PNG => PNG.sync.read(readFileSync(join(dir, 'tiles', `still-${k}.png`)));
  const field = read('field');
  const ramp = read('ramp');
  const plate = await wholeOf(index.units, scene.width, scene.height, (u) => readLayer(async (f) => readFileSync(join(dir, f)), u.layers.find((l) => l.name === 'ground')!));
  const r = regrow(field, ramp, plate, scene.width, scene.height);
  mkdirSync(join(resolve(out), 'tiles'), { recursive: true });
  writeNew(join(resolve(out), 'tiles', 'still-field.png'), png(r.field, field.width, field.height));
  writeNew(join(resolve(out), 'tiles', 'still-ramp.png'), png(r.ramp, ramp.width, ramp.height));
  const files = index.still?.tone ?? [];
  const old = files.map((f) => PNG.sync.read(readFileSync(join(dir, f))));
  if (old.length) {
    const tone = await wholeOf(index.units, scene.width, scene.height, (u) => old[index.units.indexOf(u)]!);
    fadeTone(tone, r.water, field.width, TEXEL, scene.width, scene.height, top);
    for (const [k, u] of index.units.entries()) {
      const was = Buffer.from(old[k]!.data);
      for (let y = 0; y < u.h; y++) old[k]!.data.set(tone.subarray(((u.y + y) * scene.width + u.x) * 4, ((u.y + y) * scene.width + u.x + u.w) * 4), y * old[k]!.width * 4);
      if (!was.equals(old[k]!.data)) writeNew(join(resolve(out), files[k]!), PNG.sync.write(old[k]!, { deflateLevel: 9 }));
    }
  }
  console.log(`${r.added} scene pixels of painted shallows joined the water, ${r.wood} of them wood or stone that stands in it`);
}
