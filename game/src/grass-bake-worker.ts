/**
 * The thread grass of the land's units, made off the main thread (a worker of its own: the shadows' reads and the cover's bakes wait behind nothing): the threads of every chunk that reaches a
 * unit, and the soft shade under them (painted-grass-edge.ts `groundShade`) baked into a copy of the unit's painted ground. The main thread places the threads and lays the picture over the
 * one it has, so the ground's shader does no work more; the picture the main thread reads (the blades' colours) stays the painted one.
 *
 * One queue for every unit asked: the chunks nearest her go first, whichever unit they are of, and are sent a few at a time; a unit's shade comes last, from the marks of all its chunks.
 */
import { discardGrassGround, prepareGrassGround, type GrassGroundRequest, type GrassGroundReply } from './grass-ground';
import { SeatBake, seatBitmaps, seatImage, type SeatReply, type SeatRequest, type SeatSource, type SeatUnit } from './painted-seat-bake';
import { meetsSeat, seatOverlap, SEAT_REACH, type SeatBox } from './painted-seat';
import { setDeep, type Deep } from './grass-trial';
import { CHUNK, setRealGrass, shapes } from './painted-threads-core';
import { FIELD_MARGIN, chunkAway, chunkGrass, realChunk, flowerTest, groundShade, packChunk, plantsOf, shadeReads, type Flowers, type Mark, type PackedChunk, type PaintedPlant } from './painted-grass-edge';

/** A unit of the land: its rectangle and the files of its ground, its walls and its meadow mask. */
export interface GrassUnit {
  x: number;
  y: number;
  w: number;
  h: number;
  ground: string;
  walls?: string;
  mask?: string;
}

export interface GrassGroundAsk extends Pick<GrassUnit, 'x' | 'y' | 'w' | 'h'> {
  unit: string;
  /** where she stands, art px */
  her: readonly [number, number];
  /** every unit of the land */
  units: readonly GrassUnit[];
  plants: readonly PaintedPlant[];
  flowers: Flowers;
  /** where deep grass grows (a trial, `off` by default) */
  deep: Deep;
  real?: boolean;
  grass: boolean;
}

/** She walked while a bake was out. */
export interface GrassHer {
  her: readonly [number, number];
}

export interface GrassGroundBaked {
  unit: string;
  /** the chunks made since the last answer */
  chunks: PackedChunk[];
  /** the unit's last answer: the bake is over */
  done: boolean;
  /** the unit's ground with its shade, stored bottom row first as the upload takes it; none when the bake failed */
  bitmap?: ImageBitmap;
  /** what the unit's bake took the worker, ms; less than 0 when it failed */
  ms: number;
}

/** how many chunks go in one answer */
const GROUP = 10;
/** a unit's shade waits while a chunk nearer her than this is still to be made, art px (a little past the far corner of a wide view) */
const SEEN = 420;

interface Pictures {
  unit: GrassUnit;
  /** the ground's own px, as wide as the unit */
  ground: ImageData;
  /** 1 where grass grows, 2 where a wall stands, a byte a px of the unit */
  marks: Uint8Array;
  roots?: Uint32Array;
}

interface Job {
  ask: GrassGroundAsk;
  todo: [number, number][];
  /** the feet's marks by chunk: the shade takes them in the chunks' own order, whatever order they were made in */
  marks: Map<string, Mark[]>;
  plant: (x: number, y: number) => boolean;
  flower: (x: number, y: number) => boolean;
  ms: number;
}

let her: readonly [number, number] = [0, 0];
const jobs: Job[] = [];
/** the units' pictures, each decoded once and kept until the queue is empty */
const pictures = new Map<string, Promise<Pictures>>();

/** A picture's px; `size`: cut to a unit's own size, as the game cuts its ground (decodeLayer), for the land's last column is narrower than its files. */
async function read(url: string, size?: { w: number; h: number }): Promise<ImageData> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const blob = await res.blob();
  const b = await (size ? createImageBitmap(blob, 0, 0, size.w, size.h) : createImageBitmap(blob));
  const c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('no 2d context');
  c.drawImage(b, 0, 0);
  b.close();
  return c.getImageData(0, 0, c.canvas.width, c.canvas.height);
}

function picturesOf(unit: GrassUnit, real?: boolean): Promise<Pictures> {
  let p = pictures.get(unit.ground);
  if (!p) {
    p = Promise.all([read(unit.ground, unit), unit.mask ? read(unit.mask) : undefined, unit.walls ? read(unit.walls) : undefined]).then(([ground, mask, walls]) => {
      const marks = new Uint8Array(unit.w * unit.h);
      const roots = real ? new Uint32Array(marks.length) : undefined;
      for (let j = 0; j < unit.h; j++) {
        for (let i = 0; i < unit.w; i++) {
          const q = mask ? (j * mask.width + i) * 4 : 0;
          const wall = walls && i < walls.width && j < walls.height && walls.data[(j * walls.width + i) * 4 + 3]! > 127;
          if (roots && !wall && mask?.data[q]) roots[j * unit.w + i] = (mask.data[q]! << 16) | (mask.data[q + 1]! << 8) | mask.data[q + 2]!;
          marks[j * unit.w + i] = (mask && i < mask.width && j < mask.height && mask.data[q]! > 127 && mask.data[q + 3]! > 127 ? 1 : 0) | (wall ? 2 : 0);
        }
      }
      return { unit, ground, marks, roots };
    });
    p.catch(() => undefined); // the chunk that needs it answers for it
    pictures.set(unit.ground, p);
  }
  return p;
}

/** The ground, the grass and the walls over a rectangle, put together from the units under it. */
async function landOver(units: readonly GrassUnit[], x: number, y: number, w: number, h: number, real?: boolean) {
  const data = new Uint8ClampedArray(w * h * 4);
  const marks = new Uint8Array(w * h);
  const roots = real ? new Uint32Array(w * h) : undefined;
  const over = units.filter((u) => u.x < x + w && u.x + u.w > x && u.y < y + h && u.y + u.h > y);
  for (const { unit: u, ground, marks: m, roots: rs } of await Promise.all(over.map((u) => picturesOf(u, real)))) {
    const x0 = Math.max(x, u.x);
    const x1 = Math.min(x + w, u.x + Math.min(u.w, ground.width));
    if (x1 <= x0) continue;
    for (let gy = Math.max(y, u.y); gy < Math.min(y + h, u.y + Math.min(u.h, ground.height)); gy++) {
      const from = (gy - u.y) * ground.width + x0 - u.x;
      const to = (gy - y) * w + x0 - x;
      data.set(ground.data.subarray(from * 4, (from + x1 - x0) * 4), to * 4);
      const mf = (gy - u.y) * u.w + x0 - u.x;
      marks.set(m.subarray(mf, mf + x1 - x0), to);
      if (roots && rs) roots.set(rs.subarray(mf, mf + x1 - x0), to);
    }
  }
  const is = (bit: number) => (px: number, py: number): boolean => {
    const i = px - x;
    const j = py - y;
    return i >= 0 && j >= 0 && i < w && j < h && (marks[j * w + i]! & bit) !== 0;
  };
  return { patch: { x, y, w, h, data }, meadow: is(1), wall: is(2), root: (px: number, py: number): number => roots?.[(py - y) * w + px - x] ?? 0 };
}

const answer = (out: GrassGroundBaked): void =>
  self.postMessage(out, { transfer: [...out.chunks.flatMap((c) => [c.at.buffer, c.colour.buffer]), ...(out.bitmap ? [out.bitmap] : [])] });

/** The next few chunks of a unit, nearest her first. */
async function someChunks(job: Job): Promise<void> {
  const { ask } = job;
  job.todo.sort((a, b) => chunkAway(a[0], a[1], ...her) - chunkAway(b[0], b[1], ...her));
  const chunks: PackedChunk[] = [];
  for (const [i, j] of job.todo.splice(0, GROUP)) {
    const land = await landOver(ask.units, i * CHUNK.w - FIELD_MARGIN, j * CHUNK.h - FIELD_MARGIN, CHUNK.w + 2 * FIELD_MARGIN, CHUNK.h + 2 * FIELD_MARGIN, ask.real);
    const from = performance.now();
    if (ask.real) {
      chunks.push(packChunk(i, j, realChunk(i, j, land.patch, land.root, (x, y) => job.plant(x, y) || job.flower(x, y))));
    } else {
      const grass = chunkGrass(i, j, land.patch, { meadow: land.meadow, plant: (x, y) => land.wall(x, y) || job.plant(x, y) }, job.flower);
      job.marks.set(`${i},${j}`, grass.marks);
      chunks.push(packChunk(i, j, grass.threads));
    }
    job.ms += performance.now() - from;
  }
  answer({ unit: ask.unit, chunks, done: false, ms: job.ms });
}

/** The unit's ground with the shade of every blade that reaches it: its last answer. */
async function shadeOf(job: Job): Promise<void> {
  const { ask } = job;
  const own = ask.units.find((u) => u.x === ask.x && u.y === ask.y);
  if (!own) throw new Error('it is not among the land\'s units');
  const { ground } = await picturesOf(own);
  const from = performance.now();
  let shade: Uint8Array | undefined;
  if (ask.grass) {
    const area = shadeReads(ask.x, ask.y, ask.w, ask.h);
    const land = await landOver(ask.units, area.x, area.y, area.w, area.h);
    const marks: Mark[] = [];
    for (let j = area.j[0]; j <= area.j[1]; j++) for (let i = area.i[0]; i <= area.i[1]; i++) for (const m of job.marks.get(`${i},${j}`) ?? []) marks.push(m);
    shade = groundShade(ask.x, ask.y, ask.w, ask.h, land.patch, marks, land.meadow, (x, y) => land.wall(x, y) || job.plant(x, y));
  }
  const image = new ImageData(new Uint8ClampedArray(ground.data), ground.width, ground.height);
  if (shade) layGrassShade(image, shade, ask.w, 0, 0);
  await withSeats(async () => {
    const unit = seatUnit(ask.unit);
    if (unit) await seats?.shade(ask, image, unit);
    const bitmap = await createImageBitmap(image, { imageOrientation: 'flipY' });
    if (unit && !skippedUnits.has(unit.key)) seatedUnits.set(ask.unit, { unit, grass: shade });
    answer({ unit: ask.unit, chunks: [], done: true, bitmap, ms: job.ms + performance.now() - from });
    if (unit) await finishGround(unit);
  });
}

/** The job to go on with: the one with the chunk nearest her. */
function nextJob(): Job {
  const away = (job: Job): number => job.todo.reduce((least, [i, j]) => Math.min(least, chunkAway(i, j, ...her)), job.todo.length ? Infinity : SEEN);
  return jobs.reduce((a, b) => (away(b) < away(a) ? b : a));
}

let running = false;
async function run(): Promise<void> {
  if (running) return;
  running = true;
  while (jobs.length) {
    const job = nextJob();
    try {
      if (job.todo.length) await someChunks(job);
      else {
        if (job.ask.real) answer({ unit: job.ask.unit, chunks: [], done: true, ms: job.ms });
        else await shadeOf(job);
        jobs.splice(jobs.indexOf(job), 1);
      }
    } catch (err) {
      console.warn(`painted: the grass of ${job.ask.unit} was not made off the main thread (${String(err)})`);
      jobs.splice(jobs.indexOf(job), 1);
      if (!job.ask.real) skipGround(job.ask.unit);
      answer({ unit: job.ask.unit, chunks: [], done: true, ms: -1 });
    }
    // what was sent meanwhile (another unit, a step of hers) is heard before the next few
    await new Promise((go) => setTimeout(go));
  }
  pictures.clear();
  running = false;
}

function layGrassShade(image: ImageData, shade: Uint8Array, stride: number, x: number, y: number): void {
  const pixels = image.data;
  for (let j = 0; j < image.height; j++) for (let i = 0; i < image.width; i++) {
    const loss = shade[(y + j) * stride + x + i]!;
    if (!loss) continue;
    const q = (j * image.width + i) * 4;
    const keep = (255 - loss) / 255;
    pixels[q] = pixels[q]! * keep;
    pixels[q + 1] = pixels[q + 1]! * keep;
    pixels[q + 2] = pixels[q + 2]! * keep;
  }
}

let seats: SeatBake | undefined;
const seatedSkins = new Set<string>();
const seatedUnits = new Map<string, { unit: SeatUnit; grass?: Uint8Array }>();
const skippedUnits = new Set<string>();
const unitDrops = new Map<string, number>();
const seatUnit = (key: string): SeatUnit | undefined => skippedUnits.has(key) ? undefined : seats?.land.units.find((u) => u.key === key);
let seatJobs: Promise<void> = Promise.resolve();
let seatWaiting = 0;

function withSeats(step: () => Promise<void>): Promise<void> {
  seatWaiting++;
  const next = seatJobs.then(step).finally(() => {
    if (--seatWaiting === 0) seats?.idle();
  });
  seatJobs = next.catch((error: unknown) => console.warn(`painted: the seat worker could not finish a job (${String(error)})`));
  return next;
}

/** A failed or late unit keeps its plain ground for this scene. */
function skipGround(key: string): void {
  if (skippedUnits.has(key)) return;
  skippedUnits.add(key);
  seatedUnits.delete(key);
  void withSeats(async () => {
    seats?.drop(key);
  }).catch(() => undefined);
}

async function finishGround(unit: SeatUnit, came: readonly SeatSource[] = []): Promise<void> {
  for (const source of came) {
    const box = await boxOf(source);
    if (box) await patchSeat(source.id, box, unit.key);
  }
  try {
    if (!skippedUnits.has(unit.key)) await seatVariants(unit);
  } catch (error) {
    console.warn(`painted: the seat variants of ${unit.key} did not load (${String(error)})`);
  }
}

function seatReply(message: SeatReply): void {
  const pictures = 'seatPicture' in message ? message.seatPicture.pair ?? [] : 'seatPatch' in message ? [message.seatPatch.bitmap]
    : 'seatVariant' in message ? message.seatVariant.pair : [];
  self.postMessage(message, { transfer: pictures });
}

/** One more try with fresh reads: a picture that did not come, or memory that was short for a moment. */
async function twice<V>(step: () => Promise<V>): Promise<V> {
  try {
    return await step();
  } catch {
    seats?.forgetReads();
    return step();
  }
}

/** Where a seat lies; where its feet cannot be read, all it could reach. */
function boxOf(source: SeatSource): Promise<SeatBox | undefined> {
  return twice(async () => seats?.bounds(source)).catch(() => ({
    x: source.x - SEAT_REACH, y: source.y - SEAT_REACH, w: source.w + 2 * SEAT_REACH, h: source.h + 2 * SEAT_REACH,
  }));
}

/** Lays a changed seat's place again on every laid unit, or on one. A unit it cannot be laid on, tried twice, goes to its plain ground: the worker already counts the change as done. */
async function patchSeat(id: string, box: SeatBox, only?: string): Promise<void> {
  for (const [key, laid] of [...seatedUnits]) {
    const rect = only !== undefined && only !== key ? undefined : seatOverlap(laid.unit, box);
    if (!rect) continue;
    try {
      await twice(() => layPatch(id, key, laid, rect));
    } catch (error) {
      console.warn(`painted: a seat of ${key} could not be laid, its ground goes plain (${String(error)})`);
      skipGround(key);
      seatReply({ seatFailed: key });
    }
  }
}

async function layPatch(id: string, key: string, { unit, grass }: { unit: SeatUnit; grass?: Uint8Array }, rect: SeatBox): Promise<void> {
  if (!seats) return;
  const { x, y } = rect;
  let image = grass ? undefined : await seats.patch(id, rect);
  const ready = !!image;
  image ??= seats.kept(unit, id);
  if (!image) {
    image = await seats.bare(unit, rect);
    if (grass) layGrassShade(image, grass, unit.w, x - unit.x, y - unit.y);
    seats.keep(unit, id, new ImageData(new Uint8ClampedArray(image.data), image.width, image.height));
  }
  if (!ready) await seats.shade(rect, image);
  const bitmap = await createImageBitmap(image, { imageOrientation: 'flipY' });
  seatReply({ seatPatch: { unit: key, drop: unitDrops.get(key) ?? 0, x: x - unit.x, y: unit.h - (y - unit.y) - rect.h, bitmap } });
}

async function changeSeat(change: Extract<SeatRequest, { seatChange: object }>['seatChange']): Promise<void> {
  if (!seats?.hasChange(change)) return;
  const { id } = change;
  const old = seats.sources.get(id);
  const touched = (source: SeatSource): boolean => [...seatedUnits.values()].some(({ unit }) => meetsSeat(unit, source, SEAT_REACH));
  const was = old && !old.off && touched(old)
    ? seats.isBuilt(old) ? seats.land.built?.[id] : await boxOf(old) : undefined;
  seats.change(change);
  const current = seats.sources.get(id);
  const now = current && !current.off && touched(current) ? await boxOf(current) : undefined;
  if (was) await patchSeat(id, was);
  const moved = now && (!was || now.x !== was.x || now.y !== was.y || now.w !== was.w || now.h !== was.h);
  if (change.forget || change.source && (moved || !now)) seats.release(id);
  if (moved) await patchSeat(id, now);
  if (change.source || change.forget) seatedSkins.delete(id);
  if (current && now) {
    const ground = [...seatedUnits.values()].find(({ unit }) => meetsSeat(unit, current, SEAT_REACH));
    if (ground) await seatVariant(current, ground.unit);
  }
}

async function seatVariant(source: SeatSource, unit: SeatUnit): Promise<void> {
  if (!seats || !source.kitTint || seats.isBuilt(source) || source.keepFrame || source.off || seatedSkins.has(source.id) || skippedUnits.has(unit.key)) return;
  const variant = await seats.variant(source);
  if (skippedUnits.has(unit.key)) {
    variant?.pair.forEach((bitmap) => bitmap.close());
    return;
  }
  seatedSkins.add(source.id);
  if (variant) seatReply({ seatVariant: { id: source.id, placement: source.kitTint, unit: unit.key, ...variant } });
}

async function seatVariants(unit: SeatUnit): Promise<void> {
  if (!seats) return;
  for (const source of seats.sources.values()) {
    if (source.kitTint && !seats.isBuilt(source) && meetsSeat(unit, source, SEAT_REACH)) await seatVariant(source, unit);
  }
}

self.onmessage = (e: MessageEvent<GrassGroundAsk | GrassHer | GrassGroundRequest | SeatRequest>): void => {
  const data = e.data;
  if ('seatLand' in data) {
    seats = new SeatBake(data.seatLand);
    void seats.openSheet();
    seatedUnits.clear();
    seatedSkins.clear();
    skippedUnits.clear();
    unitDrops.clear();
    return;
  }
  if ('seatSkip' in data) {
    skipGround(data.seatSkip);
    return;
  }
  if ('seatDrop' in data) {
    void withSeats(async () => {
      seatedUnits.delete(data.seatDrop);
      unitDrops.set(data.seatDrop, (unitDrops.get(data.seatDrop) ?? 0) + 1);
      seats?.drop(data.seatDrop);
    }).catch(() => undefined);
    return;
  }
  if ('seatArt' in data) {
    const { art, bitmap } = data.seatArt;
    void withSeats(async () => {
      if (seats) seats.art(art, await seatImage(bitmap, bitmap.width, bitmap.height));
      else bitmap.close();
    }).catch(() => undefined);
    return;
  }
  if ('seatChange' in data) {
    if (!seatWaiting && !seats?.hasChange(data.seatChange)) return;
    void withSeats(() => changeSeat(data.seatChange)).catch(() => undefined);
    return;
  }
  if ('seatPicture' in data) {
    const { request, source, layer, w, h, wind } = data.seatPicture;
    void withSeats(async () => {
      const image = await seatImage(layer, w, h);
      await seats?.tint(source, image, wind);
      const pair = await seatBitmaps(image);
      seatReply({ seatPicture: { request, pair } });
    }).catch(() => seatReply({ seatPicture: { request } }));
    return;
  }
  if ('groundPicture' in data) {
    const { request, groundPicture: input } = data;
    const paint = async (): Promise<void> => {
      const unit = input.seatUnit ? seatUnit(input.seatUnit) : undefined;
      // on the build's own ground a thing that only came is laid after it stands: the first look waits for no repair
      const built = !!seats?.land.built && !!input.seated;
      const mend = !built || !!unit && !!seats?.needsRepair(unit);
      const picture = await prepareGrassGround(input, true, undefined, unit && mend ? async (source) => {
        const bitmap = await createImageBitmap(source);
        const image = await seatImage(bitmap, input.w, input.h);
        if (built) await seats?.repair(unit, image);
        else await seats?.shade(unit, image, unit);
        const ctx = new OffscreenCanvas(input.w, input.h).getContext('2d');
        if (!ctx) throw new Error('no 2d context for seated ground');
        ctx.putImageData(image, 0, 0);
        return ctx.canvas;
      } : undefined);
      try {
        if (unit && skippedUnits.has(unit.key)) {
          discardGrassGround(picture);
          return;
        }
        if (unit) seatedUnits.set(unit.key, { unit });
        const transfer = [...picture, ...(picture.cuts ?? []), ...(picture.mask ? [picture.mask.data.buffer] : [])];
        self.postMessage({ request, picture } satisfies GrassGroundReply, { transfer });
      } catch (error) {
        discardGrassGround(picture);
        throw error;
      }
      if (unit) await finishGround(unit, mend ? [] : seats?.cameTo(unit));
    };
    void (input.seatUnit ? withSeats(paint) : paint()).catch(() => {
      if (input.seatUnit) skipGround(input.seatUnit);
      self.postMessage({ request, picture: null } satisfies GrassGroundReply);
    });
    return;
  }
  her = data.her;
  if (!('unit' in data)) return;
  const ask = data;
  setDeep(ask.deep);
  setRealGrass(!!ask.real);
  if (ask.real && ask.grass) shapes();
  const area = shadeReads(ask.x, ask.y, ask.w, ask.h);
  const todo: Job['todo'] = [];
  if (ask.grass) for (let j = area.j[0]; j <= area.j[1]; j++) for (let i = area.i[0]; i <= area.i[1]; i++) todo.push([i, j]);
  jobs.push({ ask, todo, marks: new Map(), plant: plantsOf(ask.plants), flower: flowerTest(ask.flowers), ms: 0 });
  void run();
};
