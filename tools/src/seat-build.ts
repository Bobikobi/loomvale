import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import type { PaintedScene } from '../../game/src/painted';
import { SeatBake, type SeatPictures, type SeatUnit } from '../../game/src/painted-seat-bake';
import { pieceSeat, woodsSeats, type BuiltSeats } from '../../game/src/painted-seat-land';
import { plateSwaps, type CutsData } from '../../game/src/painted-cuts-core';
import { parseGround } from '../../game/src/painted-kinds';
import { parseHeights } from '../../game/src/painted-heights';
import { parsePieces } from '../../game/src/painted-pieces';
import { parseRests } from '../../game/src/painted-rests';
import { layerKey, type WindSheets } from '../../game/src/painted-stream';
import type { WoodsData } from '../../game/src/painted-woods';

function image(width: number, height: number, data = new Uint8ClampedArray(width * height * 4)): ImageData {
  return { width, height, data, colorSpace: 'srgb' };
}

export async function readSeatPixels(file: string): Promise<ImageData> {
  const { data, info } = await sharp(file).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return image(info.width, info.height, new Uint8ClampedArray(data));
}

function overlay(dst: ImageData, src: ImageData, sx: number, sy: number, w: number, h: number, x: number, y: number): void {
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const s = ((sy + row) * src.width + sx + col) * 4;
    const d = ((y + row) * dst.width + x + col) * 4;
    const a = src.data[s + 3]!;
    if (!a) continue;
    const behind = dst.data[d + 3]! * (255 - a) / 255;
    const alpha = a + behind;
    for (let c = 0; c < 3; c++) dst.data[d + c] = (src.data[s + c]! * a + dst.data[d + c]! * behind) / alpha;
    dst.data[d + 3] = alpha;
  }
}

export async function valleySeatPictures(land: string, grass: string, save: (file: string, picture: ImageData) => Promise<void>): Promise<BuiltSeats> {
  const json = async <T>(file: string): Promise<T> => JSON.parse(await readFile(join(land, file), 'utf8')) as T;
  grass = resolve(grass);
  const scene = await json<PaintedScene>('scene.json');
  const tiles = scene.tiles;
  if (!tiles) throw new Error('The valley has no streamed ground for seats');
  const [ids, rests, heights, kinds, woods, cuts] = await Promise.all([
    json('pieces.json').then((raw) => parsePieces(raw, scene.id)),
    json('rests.json').then((raw) => parseRests(raw, scene.id)),
    json('heights.json').then((raw) => parseHeights(raw, scene.id)),
    json('ground.json').then((raw) => parseGround(raw, scene.id)),
    json<WoodsData>('woods.json'),
    json<CutsData>('cuts.json'),
  ]);
  const pieces = scene.objects.map((object, i) => pieceSeat(object, i, tiles, ids, rests, heights));
  const byObject = new Map(scene.objects.map((object, i) => [object.i, pieces[i]]));
  const grove = woodsSeats(woods);
  const sources = [...pieces.flatMap((piece) => piece ? [piece] : []), ...grove];
  const units = tiles.units.map((unit, i): SeatUnit => {
    const ground = unit.layers.find((layer) => layer.name === 'ground');
    if (!ground) throw new Error(`Missing ground for ${unit.ux},${unit.uy}`);
    const mask = tiles.grass?.mask[i];
    return {
      key: layerKey(unit, 'ground'), x: unit.x, y: unit.y, w: unit.w, h: unit.h, ground: ground.file,
      patch: mask ? join(grass, `ground-${unit.ux}-${unit.uy}.webp`) : undefined,
      mask: mask ? join(grass, `grass-${unit.ux}-${unit.uy}.png`) : undefined,
    };
  });
  const read = (file: string) => readSeatPixels(resolve(land, file));
  const pictures: SeatPictures = {
    read,
    async plate(unit) {
      const base = await read(unit.ground);
      if (unit.patch) {
        const cover = await read(unit.patch);
        overlay(base, cover, 0, 0, cover.width, cover.height, 0, 0);
      }
      return base;
    },
  };
  const bake = new SeatBake({ units, kinds, sources, heather: [] }, pictures);
  const files: Record<string, string> = {};
  const bounds: BuiltSeats['bounds'] = Object.fromEntries((await Promise.all(sources.filter((source) => !source.off).map(async (source) => {
    const box = await bake.bounds(source);
    return box ? [[source.id, { x: box.x, y: box.y, w: box.w, h: box.h }]] : [];
  }))).flat());
  const publish = async (file: string, picture: ImageData) => {
    const out = `seats/${file}`;
    await save(out, picture);
    files[file] = out;
  };
  const swaps = plateSwaps(cuts, scene.objects);
  const cutSheet = await read('cuts.png');
  for (const [i, unit] of units.entries()) {
    const ground = await pictures.plate(unit);
    await bake.shade(unit, ground);
    await publish(unit.ground, ground);
    const meta = tiles.units[i]!;
    const objects = meta.layers.find((layer) => layer.name === 'objects');
    if (objects) {
      const sheet = await read(objects.file);
      for (const swap of swaps) {
        const slot = tiles.pieces[swap.piece];
        if (!slot || slot[0] !== i) continue;
        const [, sx, sy] = slot;
        const cut = cuts.pieces[swap.cut]!;
        const { x, y, w, h } = swap.from;
        overlay(sheet, cutSheet, cut.sx + x, cut.sy + y, w, h, sx + swap.at.x, sy + swap.at.y);
      }
      await bake.tint(objects.file, sheet);
      await publish(objects.file, sheet);
    }
    if (meta.wind) for (const sheet of (await json<WindSheets>(meta.wind)).sheets) {
      const colour = await read(sheet.c);
      await bake.tint(sheet.c, colour, sheet.place.flatMap(([i, lean, k, x, y]) => {
        const piece = byObject.get(i);
        return piece ? [{ id: piece.id, lean, k, x, y }] : [];
      }));
      await publish(sheet.c, colour);
    }
  }
  const bareWoods = await read('woods.png');
  const woodland = image(bareWoods.width, Math.max(bareWoods.height, ...grove.map((s) => (s.tintAt?.[1] ?? s.sy) + s.h)));
  overlay(woodland, bareWoods, 0, 0, bareWoods.width, bareWoods.height, 0, 0);
  for (const { sx, sy, w, h, tintAt } of grove) {
    if (tintAt) overlay(woodland, bareWoods, sx, sy, w, h, tintAt[0], tintAt[1]);
  }
  await bake.tint('woods.png', woodland);
  await publish('woods.png', woodland);
  return { files, bounds };
}

export async function writeSeatPixels(file: string, picture: ImageData): Promise<void> {
  const encode = sharp(picture.data, { raw: { width: picture.width, height: picture.height, channels: 4 } });
  await mkdir(dirname(file), { recursive: true });
  if (file.endsWith('.webp')) await encode.webp({ lossless: true, exact: true }).toFile(file);
  else await encode.png().toFile(file);
  const decoded = await readSeatPixels(file);
  if (!Buffer.from(decoded.data).equals(Buffer.from(picture.data))) throw new Error(`Lossless seat encoding failed for ${file}`);
}

export async function buildValleySeats(publicDir: string): Promise<void> {
  const start = performance.now();
  const land = join(publicDir, 'painted/valley-v1');
  const grass = join(publicDir, 'real-grass/valley-v1');
  try {
    await stat(join(land, 'scene.json'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    console.log('Seats: painted valley assets are absent');
    return;
  }
  const staging = join(land, 'seats.build');
  await rm(staging, { recursive: true, force: true });
  try {
    const index = await valleySeatPictures(land, grass, (file, picture) =>
      writeSeatPixels(join(staging, file.slice('seats/'.length)), picture));
    const manifest = JSON.stringify(index);
    await writeFile(join(staging, 'index.json'), manifest);
    const before = await Promise.all(Object.keys(index.files).map((file) => stat(join(land, file))));
    const patches = await Promise.all(Object.keys(index.files).filter((file) => /^tiles\/ground-/.test(file))
      .map((file) => stat(join(grass, file.slice('tiles/'.length)))));
    const after = await Promise.all(Object.values(index.files).map((file) => stat(join(staging, file.slice('seats/'.length)))));
    const bytes = (list: typeof before) => list.reduce((sum, file) => sum + file.size, 0);
    await rm(join(land, 'seats'), { recursive: true, force: true });
    await rename(staging, join(land, 'seats'));
    console.log(`Seats: ${after.length} pictures, ${bytes(before) + bytes(patches)} → ${bytes(after) + bytes(patches) + Buffer.byteLength(manifest)} served bytes, ${((performance.now() - start) / 1000).toFixed(2)} s`);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await buildValleySeats(resolve('game/public'));
}
