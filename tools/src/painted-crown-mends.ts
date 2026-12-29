/** Apply tracked leaf-tip copies to a streamed land's existing atlas slots during the build. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import sharp from 'sharp';
import type { PaintedScene } from '../../game/src/painted';
import type { WindSheets } from '../../game/src/painted-stream';
import { leanCopy } from '../../game/src/painted-wind';
import type { WoodsData } from '../../game/src/painted-woods';

type Copy = [toX: number, toY: number, fromX: number, fromY: number, length: number];
type Size = { w: number; h: number };
type Slot = Size & { sx: number; sy: number };
type Raster = { bytes: Buffer; width: number; height: number };
/** `of`: the first 12 hex digits of the sha256 of the crown's stored colour pixels (RGBA, row by row): the copies name places in that very drawing */
type Patch = Size & { of: string; copy: Copy[] };
interface Mends {
  plates: Record<string, Patch>;
  woods: Record<string, Patch>;
}

function crop(image: Raster, { sx, sy, w, h }: Slot): Buffer {
  if (sx < 0 || sy < 0 || sx + w > image.width || sy + h > image.height) throw new Error('crown slot outside atlas');
  const bytes = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((sy + y) * image.width + sx) * 4;
    image.bytes.copy(bytes, y * w * 4, from, from + w * 4);
  }
  return bytes;
}

function mend(id: string, color: Raster, normal: Raster, slot: Slot, patch: Patch) {
  const { sx, sy, w, h } = slot;
  if (w !== patch.w || h !== patch.h) throw new Error(`crown ${id}: its slot's size changed`);
  const before = [crop(color, slot), crop(normal, slot)] as const;
  const drawn = createHash('sha256').update(before[0]).digest('hex').slice(0, 12);
  if (drawn !== patch.of) throw new Error(`crown ${id}: its drawing changed (${drawn}, the mend is for ${patch.of}): take its row out of the crown mends or measure it again`);
  const after = [Buffer.from(before[0]), Buffer.from(before[1])] as const;
  for (const [x, y, u, v, length] of patch.copy) {
    if (![x, y, u, v, length].every(Number.isInteger) || length < 1 ||
        x < 0 || u < 0 || x + length > w || u + length > w || y < 0 || v < 0 || y >= h || v >= h) {
      throw new Error('leaf tip outside its crown');
    }
    const from = (v * w + u) * 4;
    for (let p = 0; p < length; p++) {
      if (before[0][from + p * 4 + 3]! < 128) throw new Error('leaf tip donor is transparent');
    }
    for (const [channel, image] of [color, normal].entries()) {
      const donor = before[channel]!;
      donor.copy(after[channel]!, (y * w + x) * 4, from, from + length * 4);
      donor.copy(image.bytes, ((sy + y) * image.width + sx + x) * 4, from, from + length * 4);
    }
  }
  return { before, after };
}

function mendWind(color: Raster, normal: Raster, { w, h }: Size, frames: ReturnType<typeof mend>,
  lean: number, bend: number, x: number, y: number): void {
  const wide = w + 2 * lean;
  const bake = ([c, n]: readonly [Buffer, Buffer]) => {
    const colors = new Uint8ClampedArray(wide * h * 4);
    const normals = new Uint8ClampedArray(colors.length);
    leanCopy(new Uint8ClampedArray(c), new Uint8ClampedArray(n), w, 0, 0, w, h, lean, bend,
      colors, normals, wide, 0, 0);
    return [colors, normals] as const;
  };
  const before = bake(frames.before);
  const after = bake(frames.after);
  for (const [channel, image] of [color, normal].entries()) {
    if (x < 0 || y < 0 || x + wide > image.width || y + h > image.height) throw new Error('wind frame outside atlas');
    const oldPixels = before[channel]!;
    const newPixels = after[channel]!;
    for (let i = 0; i < newPixels.length; i += 4) {
      if (newPixels[i] === oldPixels[i] && newPixels[i + 1] === oldPixels[i + 1] &&
          newPixels[i + 2] === oldPixels[i + 2] && newPixels[i + 3] === oldPixels[i + 3]) continue;
      const pixel = i / 4;
      const dest = ((y + Math.floor(pixel / wide)) * image.width + x + pixel % wide) * 4;
      image.bytes.set(newPixels.subarray(i, i + 4), dest);
    }
  }
}

const sum = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

/**
 * Applies the mends to a staged land. The smallest sheets take half a minute to write, so what was written is kept in `cache`, under a name made of everything it comes from
 * (the land's manifest, the mends, the woods' two sheets and this file), and the next staging copies it.
 */
export async function applyCrownMends(root: string, mendFile: string, write: (path: string, data: Uint8Array) => void,
  cache?: { dir: string; manifest: string }): Promise<'made' | 'kept'> {
  if (!cache) {
    await makeCrownMends(root, mendFile, write);
    return 'made';
  }
  const from = [cache.manifest, mendFile, join(root, 'woods.png'), join(root, 'woods_n.png'), fileURLToPath(import.meta.url)];
  const kept = join(cache.dir, `crown-mends-${sum(Buffer.from(from.map((f) => sum(readFileSync(f))).join())).slice(0, 16)}`);
  const listed = join(kept, 'list.json');
  if (existsSync(listed)) {
    const files = Object.entries(JSON.parse(readFileSync(listed, 'utf8')) as Record<string, string>)
      .map(([file, hash]) => ({ file, hash, at: join(kept, file) }))
      .map(({ file, hash, at }) => ({ file, hash, data: existsSync(at) ? readFileSync(at) : undefined }));
    if (files.every(({ hash, data }) => data && sum(data) === hash)) {
      for (const { file, data } of files) write(join(root, file), data!);
      return 'kept';
    }
  }
  const list: Record<string, string> = {};
  await makeCrownMends(root, mendFile, (path, data) => {
    const file = relative(root, path);
    list[file] = sum(data);
    write(join(kept, file), data);
    write(path, data);
  });
  // last, so a staging that was stopped half way leaves no list to trust
  write(listed, Buffer.from(JSON.stringify(list)));
  return 'made';
}

async function makeCrownMends(root: string, mendFile: string, write: (path: string, data: Uint8Array) => void): Promise<void> {
  const patches = JSON.parse(readFileSync(mendFile, 'utf8')) as Mends;
  const read = <T>(file: string): T => JSON.parse(readFileSync(join(root, file), 'utf8')) as T;
  const images = new Map<string, Promise<Raster>>();
  function image(file: string): Promise<Raster> {
    let pending = images.get(file);
    if (!pending) {
      pending = sharp(join(root, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
        .then(({ data, info }) => ({ bytes: data, width: info.width, height: info.height }));
      images.set(file, pending);
    }
    return pending;
  }
  const outputs = new Map<string, Buffer>();
  const windColors = new Set<string>();
  const { objects, tiles } = read<PaintedScene>('scene.json');
  if (!tiles) throw new Error('crown mends require a streamed scene');
  const plates = Object.entries(patches.plates);
  for (const [index, unit] of tiles.units.entries()) {
    const selected = plates.filter(([id]) => tiles.pieces[Number(id)]?.[0] === index);
    if (!selected.length) continue;
    const layer = (name: string) => {
      const file = unit.layers.find((row) => row.name === name)?.file;
      if (!file) throw new Error(`missing ${name} for painted unit ${index}`);
      return image(file);
    };
    const [color, normal] = await Promise.all([layer('objects'), layer('objects-n')]);
    if (!unit.alpha || !unit.wind) throw new Error(`missing baked alpha or wind for painted unit ${index}`);
    const alpha = inflateSync(readFileSync(join(root, unit.alpha)));
    if (alpha.length !== color.width * color.height) throw new Error('crown alpha size differs from its atlas');
    const { sheets } = read<WindSheets>(unit.wind);
    for (const [id, patch] of selected) {
      const i = Number(id);
      const obj = objects[i];
      if (obj?.i !== i) throw new Error(`missing crown ${id}`);
      const [, sx, sy] = tiles.pieces[i]!;
      const frames = mend(id, color, normal, { ...obj, sx, sy }, patch);
      for (const [x, y, , , length] of patch.copy) {
        const pixel = (sy + y) * color.width + sx + x;
        for (let p = 0; p < length; p++) alpha[pixel + p] = color.bytes[(pixel + p) * 4 + 3]!;
      }
      for (const sheet of sheets) {
        const placements = sheet.place.filter(([piece]) => piece === i);
        if (!placements.length) continue;
        windColors.add(sheet.c);
        const [c, n] = await Promise.all([image(sheet.c), image(sheet.n)]);
        for (const [, lean, bend, x, y] of placements) mendWind(c, n, obj, frames, lean, bend, x, y);
      }
    }
    outputs.set(unit.alpha, deflateSync(alpha, { level: 9 }));
  }
  for (const id of Object.keys(patches.plates)) {
    if (!tiles.pieces[Number(id)]) throw new Error(`missing crown slot ${id}`);
  }

  if (Object.keys(patches.woods).length) {
    const { trees } = read<WoodsData>('woods.json');
    const [color, normal] = await Promise.all([image('woods.png'), image('woods_n.png')]);
    for (const [id, patch] of Object.entries(patches.woods)) {
      const slot = trees.find((tree) => tree.id === id);
      if (!slot) throw new Error(`missing woodland crown ${id}`);
      mend(id, color, normal, slot, patch);
    }
  }

  // The verified source blobs can be hard-linked into the public folder. Replace each file atomically.
  await Promise.all([...images].map(async ([file, pending]) => {
    const { bytes, width, height } = await pending;
    const raster = sharp(bytes, { raw: { width, height, channels: 4 } });
    // The wind color sheets repeat each crown across its bends. The exporter's lossless settings
    // compress those repeats more closely than the default WebP settings.
    const webp = windColors.has(file) ? { lossless: true, quality: 100, effort: 6 } : { lossless: true };
    outputs.set(file, await (file.endsWith('.png') ? raster.png() : raster.webp(webp)).toBuffer());
  }));
  for (const [file, data] of outputs) write(join(root, file), data);
}
