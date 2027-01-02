import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import type { Bundle } from '@game/kernel';
import { recolour, shiftTrunk, trunkShift } from '../../game/src/painted-bark-core';
import { joinTrees, parseTrees } from '../../game/src/painted-fall';
import { barkSetOf } from '../../game/src/painted-bark-placement';
import { valleyFindSeats, valleyKitSeats, type KitSeatPlacement } from '../../game/src/painted-kit-seats';
import { packShelves } from './kit/atlas';
import type { PaintedScene } from '../../game/src/painted';
import { SeatBake, type SeatPictures, type SeatSource, type SeatUnit } from '../../game/src/painted-seat-bake';
import { movingPieces, pieceSeat, seatedObject, woodsSeats, type BuiltSeats } from '../../game/src/painted-seat-land';
import { plateSwaps, type CutsData } from '../../game/src/painted-cuts-core';
import { slotHeight, type BareSeats } from '../../game/src/painted-seat-sheet';
import type { SeatBox } from '../../game/src/painted-seat';
import type { BlocksFile } from '../../game/src/painted-blocks';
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

export async function readValleySeatInputs(land: string) {
  const json = async <T>(file: string): Promise<T> => JSON.parse(await readFile(join(land, file), 'utf8')) as T;
  const scene = await json<PaintedScene>('scene.json');
  const tiles = scene.tiles;
  if (!tiles) throw new Error('The valley has no streamed ground for seats');
  const [ids, rests, heights, kinds, woods, cuts, blocks] = await Promise.all([
    json('pieces.json').then((raw) => parsePieces(raw, scene.id)),
    json('rests.json').then((raw) => parseRests(raw, scene.id)),
    json('heights.json').then((raw) => parseHeights(raw, scene.id)),
    json('ground.json').then((raw) => parseGround(raw, scene.id)),
    json<WoodsData>('woods.json'),
    json<CutsData>('cuts.json'),
    json<BlocksFile>('blocks.json'),
  ]);
  const raw = JSON.parse(await readFile(new URL('../../game/src/generated/bundle.json', import.meta.url), 'utf8')) as Bundle;
  const trees = joinTrees(parseTrees(await json('trees.json'), scene.id), ids, scene.objects);
  return { json, raw, scene, tiles, ids, rests, heights, kinds, woods, cuts, blocks, trees };
}

export async function readKitSeatArt(land: string, sceneId: string, placements: readonly KitSeatPlacement[]) {
  const bark = barkSetOf(sceneId);
  const kitArt = new Map<string, ImageData>();
  const sheets = new Map<string, Promise<ImageData>>();
  for (const { source, frame } of placements) {
    if (kitArt.has(source.art)) continue;
    const file = frame.file === 'cuts.png' ? join(land, frame.file) : resolve(land, '../..', frame.file);
    let pending = sheets.get(file);
    if (!pending) {
      pending = readSeatPixels(file);
      sheets.set(file, pending);
    }
    const picture = image(frame.w, frame.h);
    const { x, y, w, h } = frame.box;
    overlay(picture, await pending, x, y, w, h, frame.left, 0);
    const copy = frame.bark;
    kitArt.set(source.art, copy
      ? image(frame.w, frame.h, new Uint8ClampedArray(shiftTrunk(recolour(picture.data, frame.w, frame.h, copy.name, bark!),
        trunkShift(copy.kind, copy.v), bark!.ramps.wood)))
      : picture);
  }
  return kitArt;
}

/** The tools beside the waking places, each with the picture the game draws of it. */
export const readFindSeats = (land: string, { raw, scene }: Pick<Awaited<ReturnType<typeof readValleySeatInputs>>, 'raw' | 'scene'>) =>
  valleyFindSeats(raw, scene, async (file, { x, y, w, h }) => {
    const picture = image(w, h);
    overlay(picture, await readSeatPixels(resolve(land, '../..', file)), x, y, w, h, 0, 0);
    return picture;
  });

export function valleySeatGround({ scene, tiles, ids, rests, heights, woods, blocks, trees }: Awaited<ReturnType<typeof readValleySeatInputs>>,
  land: string, grass: string) {
  grass = resolve(grass);
  const seated = seatedObject(ids, blocks);
  const pieces = scene.objects.map((object, i) => seated(object.i) ? pieceSeat(object, i, tiles, ids, rests, heights) : undefined);
  const moving = movingPieces(ids, rests, blocks, trees.values());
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
  const read = async (file: string) => readSeatPixels(resolve(land, file));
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
  return { sources, grove, byObject, units, pictures, moving };
}

export async function valleySeatPictures(land: string, grass: string, save: (file: string, picture: ImageData) => Promise<void>): Promise<BuiltSeats> {
  const inputs = await readValleySeatInputs(land);
  const { json, raw, scene, tiles, rests, kinds, cuts, trees } = inputs;
  const kitPlacements = valleyKitSeats(raw, scene, cuts, rests, trees);
  const kitArt = await readKitSeatArt(land, scene.id, kitPlacements);
  const looks = kitPlacements.flatMap(({ source, looks }) => (looks ?? []).map((look, i) => ({ ...look, source: { ...look.source, id: `${source.id}?${i}` } })));
  const lookArt = await readKitSeatArt(land, scene.id, looks);
  const finds = await readFindSeats(land, inputs);
  for (const { source, picture } of finds) lookArt.set(source.art, image(picture.width, picture.height, picture.data));
  const { sources: plateSources, grove, byObject, units, pictures: bare, moving } = valleySeatGround(inputs, land, grass);
  const sources = [...plateSources, ...kitPlacements.map(({ source }) => source)];
  const read = bare.read;
  const pictures: SeatPictures = { ...bare, async read(file) { return kitArt.get(file) ?? lookArt.get(file) ?? read(file); } };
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
  const slots: { source: SeatSource; box: SeatBox }[] = [];
  const changing = [
    ...plateSources.filter(({ id }) => moving.has(id.replace(/^woods:/, ''))).map((source) => ({ source, drawn: [source] })),
    ...kitPlacements.flatMap(({ source, looks: own }) => own ? [{ source, drawn: [source, ...looks.flatMap((look) => look.source.id.startsWith(`${source.id}?`) ? [look.source] : [])] }] : []),
    ...finds.map(({ source }) => ({ source, drawn: [source] })),
  ];
  for (const { source, drawn } of changing) {
    const boxes = (await Promise.all(drawn.map((look) => bake.bounds(look)))).flatMap((box) => box ?? []);
    if (!boxes.length) continue;
    const x = Math.min(...boxes.map((box) => box.x)), y = Math.min(...boxes.map((box) => box.y));
    slots.push({ source, box: { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y } });
  }
  const swaps = plateSwaps(cuts, scene.objects);
  const windSheets: Promise<void>[] = [];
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
      windSheets.push(publish(sheet.c, colour));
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
  const room = packShelves(slots.map(({ source, box }) => ({ id: source.id, w: box.w, h: slotHeight(box) })), 1024);
  if (room.left.length || room.sheets.length !== 1) throw new Error('The ground under the seats that change exceeds its sheet');
  const ground = image(room.sheets[0]!.w, room.sheets[0]!.h);
  for (let i = 3; i < ground.data.length; i += 4) ground.data[i] = 255;
  const at: Record<string, BareSeats['at'][string]> = {};
  for (const { source, box } of slots) {
    const { x, y } = room.rects.get(source.id)!;
    await bake.writeSlot(source, box, ground, x, y);
    at[source.id] = [box.x, box.y, box.w, box.h, x, y];
  }
  const bareSheet: BareSeats = { file: 'seats/bare.webp', at };
  await save(bareSheet.file, ground);
  const kit: NonNullable<BuiltSeats['kit']> = {};
  const kitSheet = 'seats/kit.png';
  const colours = new Map(kitArt);
  const skins = new Map<string, string>();
  for (const { source } of kitPlacements) {
    if (!source.kitTint || source.keepFrame) continue;
    const tint = await bake.kitColour(source, kitArt.get(source.art)!);
    if (!tint) continue;
    const key = `${source.art}:${tint.skin}`;
    colours.set(key, tint.picture);
    skins.set(source.id, tint.skin);
  }
  const packed = packShelves([...colours].map(([id, picture]) => ({ id, w: picture.width, h: picture.height })), 4096);
  if (packed.left.length || packed.sheets.length !== 1) throw new Error('The valley kit seats exceed their sheet');
  const sheet = image(packed.sheets[0]!.w, packed.sheets[0]!.h);
  for (const [key, picture] of colours) {
    const { x, y, w, h } = packed.rects.get(key)!;
    overlay(sheet, picture, 0, 0, w, h, x, y);
  }
  for (const { source, waitingForBark } of kitPlacements) {
    const { x, y, w, h } = packed.rects.get(source.art)!;
    const skin = skins.get(source.id);
    const rect = skin && packed.rects.get(`${source.art}:${skin}`);
    kit[source.id] = {
      source: { ...source, picture: { file: kitSheet, x, y, w, h } },
      tint: skin && rect ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h, skin } : undefined,
      waitingForBark,
    };
  }
  await Promise.all([save(kitSheet, sheet), ...windSheets]);
  return { files, bounds, kit, kitSheet, bare: bareSheet };
}

/** The small sheet of bare ground is soon packed. A wind sheet at the full effort is a third of the size with the same pixels, for 10 to 18 s of packing; the other pictures gain little by it. */
const packedHard = (file: string): boolean => /(^|\/)(w-[^/]*-c|bare)\.webp$/.test(file);

export async function writeSeatPixels(file: string, picture: ImageData): Promise<void> {
  const encode = sharp(picture.data, { raw: { width: picture.width, height: picture.height, channels: 4 } });
  await mkdir(dirname(file), { recursive: true });
  if (file.endsWith('.webp')) await encode.webp({ lossless: true, exact: true, ...(packedHard(file) && { effort: 6, quality: 100 }) }).toFile(file);
  else await encode.png().toFile(file);
  const decoded = await readSeatPixels(file);
  if (!Buffer.from(decoded.data).equals(Buffer.from(picture.data))) throw new Error(`Lossless seat encoding failed for ${file}`);
}

/** The index with every picture asked for by what is in it: an index and a picture of two builds, one of them kept by a browser, would lay a seat's ground in another's place. */
export async function seatRevisions(index: BuiltSeats, read: (file: string) => Promise<Buffer>): Promise<BuiltSeats> {
  const named = new Map<string, Promise<string>>();
  const name = (file: string): Promise<string> => {
    let at = named.get(file);
    if (!at) named.set(file, at = read(file).then((bytes) => `${file}?v=${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}`));
    return at;
  };
  const files = Object.fromEntries(await Promise.all(Object.entries(index.files).map(async ([from, file]) => [from, await name(file)] as const)));
  const kit = index.kit && Object.fromEntries(await Promise.all(Object.entries(index.kit).map(async ([id, seat]) => {
    const { picture } = seat.source;
    return [id, picture ? { ...seat, source: { ...seat.source, picture: { ...picture, file: await name(picture.file) } } } : seat] as const;
  })));
  return { ...index, files, kit, kitSheet: index.kitSheet && await name(index.kitSheet), bare: index.bare && { ...index.bare, file: await name(index.bare.file) } };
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
    const manifest = JSON.stringify(await seatRevisions(index, (file) => readFile(join(staging, file.slice('seats/'.length)))));
    await writeFile(join(staging, 'index.json'), manifest);
    const before = await Promise.all(Object.keys(index.files).map((file) => stat(join(land, file))));
    const patches = await Promise.all(Object.keys(index.files).filter((file) => /^tiles\/ground-/.test(file))
      .map((file) => stat(join(grass, file.slice('tiles/'.length)))));
    const files = [...Object.values(index.files), ...(index.kitSheet ? [index.kitSheet] : []), ...(index.bare ? [index.bare.file] : [])];
    const after = await Promise.all(files.map((file) => stat(join(staging, file.slice('seats/'.length)))));
    const bytes = (list: typeof before) => list.reduce((sum, file) => sum + file.size, 0);
    await rm(join(land, 'seats'), { recursive: true, force: true });
    await rename(staging, join(land, 'seats'));
    console.log(`Seats: ${after.length} pictures, ${bytes(before) + bytes(patches)} → ${bytes(after) + bytes(patches) + Buffer.byteLength(manifest)} served bytes, ${((performance.now() - start) / 1000).toFixed(2)} s`);
    if (index.bare) {
      const file = join(land, index.bare.file);
      const { width, height } = await sharp(file).metadata();
      const slots = Object.values(index.bare.at);
      console.log(`Seats: bare ground under ${slots.length} that can change, ${slots.reduce((sum, [, , w, h]) => sum + w * h, 0)} px of ground, ${width}x${height}: ${width * height * 4} bytes of memory, ${(await stat(file)).size} to download`);
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await buildValleySeats(resolve('game/public'));
}
