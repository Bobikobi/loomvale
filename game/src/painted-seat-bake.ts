import type { GroundKinds } from './painted-kinds';
import type { ContactPoint } from '../../tools/src/seat/footprint';
import { plantsOf, type PaintedPlant } from './painted-grass-edge';
import { leanRow } from './painted-wind';
import { footprintOfSeat, makeSeat, meetsSeat, seatMaterial, seatOverlap, SEAT_REACH, shadeSeats, stampSeat, tintSeat, tintSeatPixel, type Seat, type SeatBox, type SeatGround, type SeatPose } from './painted-seat';
import { MATERIALS, SeatSlot, writeSlot, type BareSeats } from './painted-seat-sheet';

export interface SeatUnit extends SeatBox {
  key: string;
  ground: string;
  patch?: string;
  mask?: string;
}

export interface SeatSource extends SeatPose {
  /** An existing atlas or an image supplied by the scene. */
  art: string;
  sx: number;
  sy: number;
  tintAt?: readonly [number, number];
  sw?: number;
  sh?: number;
  flip?: boolean;
  turn?: { left: number; top: number; w: number; h: number; cos: number; sin: number };
  off?: boolean;
  movable?: boolean;
  kitTint?: string;
  placement?: string;
  /** A stand-alone frame packed by the build, read only when a repair overlaps it. */
  picture?: SeatBox & { file: string };
  /** The live sprite swaps frames and needs its original texture. */
  keepFrame?: boolean;
}

export interface SeatLand {
  units: readonly SeatUnit[];
  kinds?: GroundKinds;
  heather: readonly PaintedPlant[];
  sources: readonly SeatSource[];
  /** Exact footprint rectangles of the seats in the published plates. */
  built?: Readonly<Record<string, SeatBox>>;
  /** The bare ground under each of them that can change. */
  bare?: BareSeats;
}

export interface SeatWindFrame {
  id: string;
  lean: number;
  k: number;
  x: number;
  y: number;
}

export interface SeatChange {
  id: string;
  off: boolean;
  source?: SeatSource;
  forget?: boolean;
}

export function sameSource(a: SeatSource, b: SeatSource): boolean {
  return a.art === b.art && a.kind === b.kind && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
    && a.sx === b.sx && a.sy === b.sy && a.sw === b.sw && a.sh === b.sh && !!a.flip === !!b.flip
    && a.rest === b.rest && !!a.movable === !!b.movable && a.kitTint === b.kitTint && a.placement === b.placement && !!a.keepFrame === !!b.keepFrame
    && JSON.stringify(a.tintAt) === JSON.stringify(b.tintAt)
    && JSON.stringify(a.turn) === JSON.stringify(b.turn) && JSON.stringify(a.footLine) === JSON.stringify(b.footLine);
}

export type SeatRequest =
  | { seatLand: SeatLand }
  | { seatPicture: { request: number; source: string; layer: Blob | ImageBitmap; w: number; h: number; wind?: readonly SeatWindFrame[] } }
  | { seatArt: { art: string; bitmap: ImageBitmap } }
  | { seatChange: SeatChange }
  | { seatDrop: string }
  | { seatSkip: string };

interface SeatSkin {
  skin: string;
  pair: [ImageBitmap, ImageBitmap];
}

export type SeatReply =
  | { seatPicture: { request: number; pair?: [ImageBitmap, ImageBitmap] } }
  /** `drop`: how many times the unit had been let go when the patch was made. One of an earlier laying is not laid. */
  | { seatPatch: { unit: string; drop: number; x: number; y: number; bitmap: ImageBitmap } }
  /** A change that could not be laid on a unit, tried twice: the page gives it its plain ground. */
  | { seatFailed: string }
  | { seatVariant: SeatSkin & { id: string; placement: string; unit: string } };

export function seatBitmaps(image: ImageData): Promise<[ImageBitmap, ImageBitmap]> {
  return Promise.all([createImageBitmap(image, { imageOrientation: 'flipY' }), createImageBitmap(image)]);
}

function cropPixels(image: ImageData, frame: SeatBox, box: SeatBox): ImageData {
  const result = new ImageData(box.w, box.h);
  for (let y = 0; y < box.h; y++) {
    const from = ((box.y - frame.y + y) * frame.w + box.x - frame.x) * 4;
    result.data.set(image.data.subarray(from, from + box.w * 4), y * box.w * 4);
  }
  return result;
}

export async function seatImage(source: Blob | ImageBitmap, w: number, h: number): Promise<ImageData> {
  const bitmap = source instanceof Blob ? await createImageBitmap(source) : source;
  try {
    const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no 2d context for painted seats');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, w, h);
  } finally {
    bitmap.close();
  }
}

export async function seatBitmap(url: string): Promise<ImageBitmap> {
  const response = await fetch(url, { cache: 'force-cache' });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return createImageBitmap(await response.blob());
}

export async function seatPlate(unit: SeatUnit): Promise<ImageData> {
  const [bare, cover] = await Promise.all([seatBitmap(unit.ground), unit.patch && seatBitmap(unit.patch).catch(() => undefined)]);
  if (!cover) return seatImage(bare, unit.w, unit.h);
  try {
    const ctx = new OffscreenCanvas(unit.w, unit.h).getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no 2d context for the ground');
    ctx.drawImage(bare, 0, 0);
    ctx.drawImage(cover, 0, 0);
    return ctx.getImageData(0, 0, unit.w, unit.h);
  } finally {
    bare.close();
    cover.close();
  }
}

export interface UnitRead {
  unit: SeatUnit;
  ground: ImageData;
  integral?: Uint32Array;
  materials?: Uint8Array;
}

export interface SeatPictures {
  read(url: string): Promise<ImageData>;
  plate(unit: SeatUnit): Promise<ImageData>;
}

const browserPictures: SeatPictures = {
  read: async (url) => {
    const bitmap = await seatBitmap(url);
    return seatImage(bitmap, bitmap.width, bitmap.height);
  },
  plate: seatPlate,
};

async function readUnit(unit: SeatUnit, pictures: SeatPictures): Promise<UnitRead> {
  const mask = unit.mask ? pictures.read(unit.mask) : undefined;
  const [ground, image] = await Promise.all([
    pictures.plate(unit),
    pictures === browserPictures ? mask?.catch(() => undefined) : mask,
  ]);
  if (!image) return { unit, ground };
  return { unit, ground, integral: meadowIntegral(unit, image.data, !!unit.patch) };
}

export function meadowIntegral(unit: SeatBox, data: Uint8ClampedArray, real: boolean): Uint32Array {
  const integral = new Uint32Array((unit.w + 1) * (unit.h + 1));
  for (let y = 0; y < unit.h; y++) {
    let n = 0;
    for (let x = 0; x < unit.w; x++) {
      const q = (y * unit.w + x) * 4;
      const mark = real ? data[q + 1]! !== 0 : data[q]! > 127 && data[q + 3]! > 127;
      n += Number(mark);
      const at = (y + 1) * (unit.w + 1) + x + 1;
      integral[at] = n + integral[at - unit.w - 1]!;
    }
  }
  return integral;
}

function nearest(reads: readonly UnitRead[], x: number, y: number): UnitRead | undefined {
  return reads.find(({ unit: u }) => x >= u.x && x < u.x + u.w && y >= u.y && y < u.y + u.h);
}

function meadowCount({ unit: u, integral: sums }: UnitRead, x: number, y: number): number {
  if (!sums) return 0;
  const l = Math.max(0, x - u.x - 2);
  const t = Math.max(0, y - u.y - 2);
  const r = Math.min(u.w, x - u.x + 3);
  const b = Math.min(u.h, y - u.y + 3);
  if (l >= r || t >= b) return 0;
  const w = u.w + 1;
  return sums[b * w + r]! - sums[t * w + r]! - sums[b * w + l]! + sums[t * w + l]!;
}

/** The same material question is used for the ground and the coloured sprite. */
export function seatGround(land: Pick<SeatLand, 'kinds'>, reads: readonly UnitRead[], heather: (x: number, y: number) => boolean): SeatGround {
  const kinds = land.kinds;
  const rgb: SeatGround['rgb'] = (x, y) => {
    const at = nearest(reads, x, y);
    if (!at) return [0, 0, 0];
    const i = ((y - at.unit.y) * at.unit.w + x - at.unit.x) * 4;
    return [at.ground.data[i]!, at.ground.data[i + 1]!, at.ground.data[i + 2]!];
  };
  return {
    rgb,
    material: (x, y) => {
      const at = nearest(reads, x, y);
      if (!at) return 'water';
      const i = (y - at.unit.y) * at.unit.w + x - at.unit.x;
      const materials = at.materials ??= new Uint8Array(at.unit.w * at.unit.h);
      const cached = materials[i]!;
      if (cached) return MATERIALS[cached - 1]!;
      if (heather(x, y)) {
        materials[i] = 1;
        return 'grass';
      }
      const patch = kinds?.patches?.find(([, l, t, r, b]) => x >= l && x < r && y >= t && y < b);
      const letter = patch?.[0] ?? (kinds && kinds.rows[Math.floor(y / kinds.cell)]?.[Math.floor(x / kinds.cell)]);
      const meadow = (letter === 'g' || letter === undefined) && reads.reduce((n, u) => n + meadowCount(u, x, y), 0) >= 13;
      const p = i * 4;
      const material = seatMaterial(letter, meadow, [at.ground.data[p]!, at.ground.data[p + 1]!, at.ground.data[p + 2]!]);
      materials[i] = MATERIALS.indexOf(material) + 1;
      return material;
    },
  };
}

const leafGreen = (r: number, g: number, b: number): boolean => g >= r + 8 && g >= b + 12;

/** How far along the foot a painted plant reaches from its nearest leaf: its petals are no green. */
const PLANT_REACH = 12;

/** Where plants are painted at the foot, in the plate under it or in the piece itself, it stands as in grass. */
function plantedGround(source: SeatSource, feet: readonly ContactPoint[], ground: SeatGround, paintedLeaf: (column: number, row: number) => boolean): SeatGround {
  const soil = feet.filter(([column, row]) => {
    const material = ground.material(source.x + column, source.y + row + 1);
    return material === 'earth' || material === 'sand';
  });
  const leaves = soil.filter(([column, row]) => [0, 1, 2].some((d) => leafGreen(...ground.rgb(source.x + column, source.y + row + d + 1)) || paintedLeaf(column, row - d)));
  const planted = new Map<number, number>();
  const near = soil.map(([column]) => leaves.some(([x]) => Math.abs(x - column) <= PLANT_REACH));
  for (let from = 0; from < soil.length;) {
    let to = from + 1;
    while (to < soil.length && near[to] === near[from] && soil[to]![0] === soil[to - 1]![0] + 1) to++;
    // a short stretch of soil beside planted ones would read as a notch cut in the foot
    const joins = (i: number, beside: number): boolean => !!near[i] && Math.abs(soil[i]![0] - soil[beside]![0]) === 1;
    if (near[from] || (to - from < PLANT_REACH && (joins(from - 1, from) || joins(to, to - 1)))) {
      for (const [column, row] of soil.slice(from, to)) planted.set(source.x + column, source.y + row + 1);
    }
    from = to;
  }
  if (!planted.size) return ground;
  return { rgb: ground.rgb, material: (x, y) => (planted.get(x) === y ? 'grass' : ground.material(x, y)) };
}

export class SeatBake {
  readonly sources = new Map<string, SeatSource>();
  private readonly silhouettes = new Map<string, ImageData>();
  private readonly bareBoxes = new Map<string, Map<string, ImageData>>();
  private readonly seats = new Map<string, Promise<Seat | undefined>>();
  private readonly changed = new Set<string>();
  private readonly baseline = new Map<string, SeatSource>();
  private readonly reads = new Map<string, Promise<UnitRead>>();
  private readonly atlases = new Map<string, Promise<ImageData>>();
  private readonly heather: (x: number, y: number) => boolean;
  private sheet?: Promise<ImageData | undefined>;

  constructor(readonly land: SeatLand, private readonly pictures: SeatPictures = browserPictures) {
    for (const source of land.sources) {
      this.sources.set(source.id, source);
      this.baseline.set(source.id, source);
    }
    this.heather = plantsOf(land.heather);
  }

  idle(): void {
    this.reads.clear();
    this.atlases.clear();
  }

  /** The sheet of bare ground, asked for once and kept: without it a repair reads the whole grounds. */
  openSheet(): Promise<ImageData | undefined> {
    const { bare, built, heather } = this.land;
    return this.sheet ??= bare && built && !heather.length
      ? this.pictures.read(bare.file).catch((error: unknown) => {
        console.warn(`painted: the sheet of bare ground did not load (${String(error)})`);
        return undefined;
      })
      : Promise.resolve(undefined);
  }

  private async slot(id: string): Promise<SeatSlot | undefined> {
    const at = this.land.bare?.at[id];
    const sheet = at && await this.openSheet();
    return sheet && new SeatSlot(sheet, at);
  }

  /** The build's side of the sheet. */
  async writeSlot(source: SeatSource, box: SeatBox, sheet: ImageData, sx: number, sy: number): Promise<void> {
    const reads = await Promise.all(this.land.units.filter((u) => meetsSeat(box, u, 3)).map((u) => this.read(u)));
    const shades = [new Uint8Array(box.w * box.h), new Uint8Array(box.w * box.h)] as const;
    for (const other of this.sources.values()) {
      const own = other.id === source.id;
      if (!own && (other.off || !meetsSeat(box, other, SEAT_REACH))) continue;
      const seat = await this.seat(other);
      if (seat) stampSeat(box, shades[Number(own)]!, seat);
    }
    writeSlot(sheet, sx, sy, box, seatGround(this.land, reads, this.heather), ...shades);
  }

  /**
   * The seated ground of a rectangle from the sheet alone, for a changed seat whose slot holds it. The slot's shades know nothing of another change: one that stands over the
   * rectangle now is laid on them, and where one stood in the build there is no answer.
   */
  async patch(id: string, rect: SeatBox): Promise<ImageData | undefined> {
    if (!this.land.bare?.at[id]) return undefined;
    const over: SeatSource[] = [];
    for (const other of this.changed) {
      if (other === id) continue;
      const before = this.land.built?.[other];
      if (before && meetsSeat(rect, before)) return undefined;
      const after = this.sources.get(other);
      if (after && !after.off && meetsSeat(rect, after, SEAT_REACH)) over.push(after);
    }
    const slot = await this.slot(id);
    if (!slot?.covers(rect)) return undefined;
    const source = this.sources.get(id);
    const stands = !!source && !source.off;
    const asBuilt = stands && this.isBaseline(source);
    const shade = slot.shade(rect, asBuilt);
    for (const standing of stands && !asBuilt ? [source, ...over] : over) {
      const seat = await this.seat(standing);
      if (seat) stampSeat(rect, shade, seat);
    }
    const image = slot.bare(rect);
    shadeSeats(image.data, shade);
    return image;
  }

  /** The drawing the build laid, whether or not it stood there. */
  private isBaseline(source: SeatSource): boolean {
    const base = this.baseline.get(source.id);
    return !!base && sameSource(base, source);
  }

  isBuilt(source: SeatSource): boolean {
    return !!source.picture && !this.changed.has(source.id);
  }

  hasChange({ id, off, source, forget }: SeatChange): boolean {
    const old = this.sources.get(id);
    if (forget) return !!old;
    if (!old) return !!source && !off;
    return !!old.off !== off || (!!source && !sameSource(old, source));
  }

  change(change: SeatChange): boolean {
    if (!this.hasChange(change)) return false;
    const { id, off, source, forget } = change;
    const old = this.sources.get(id);
    this.seats.delete(id);
    if (forget) this.sources.delete(id);
    else if (source ?? old) this.sources.set(id, { ...(source ?? old)!, off });
    const base = this.baseline.get(id);
    const next = this.sources.get(id);
    if ((!base || base.off) && (!next || next.off) || base && next && !!base.off === !!next.off && sameSource(base, next)) {
      this.changed.delete(id);
    } else {
      this.changed.add(id);
    }
    return true;
  }

  /** Restore each changed footprint before applying all seats that overlap it. */
  async repair(unit: SeatUnit, image: ImageData): Promise<number> {
    if (!this.land.built || !this.changed.size) return 0;
    const repairs: { rect: SeatBox; parts: { id: string; rect: SeatBox }[] }[] = [];
    for (const id of this.changed) {
      const before = this.land.built[id];
      const source = this.sources.get(id);
      const after = source && !source.off && meetsSeat(unit, source, SEAT_REACH) ? await this.bounds(source) : undefined;
      for (const box of [before, after]) {
        const rect = box && seatOverlap(unit, box);
        if (!rect) continue;
        let { x, y, w, h } = rect;
        const parts = [{ id, rect }];
        for (let i = 0; i < repairs.length;) {
          const { rect: other, parts: others } = repairs[i]!;
          if (!meetsSeat({ x, y, w, h }, other)) {
            i++;
            continue;
          }
          const right = Math.max(x + w, other.x + other.w);
          const bottom = Math.max(y + h, other.y + other.h);
          x = Math.min(x, other.x);
          y = Math.min(y, other.y);
          w = right - x;
          h = bottom - y;
          parts.push(...others);
          repairs.splice(i, 1);
          i = 0;
        }
        repairs.push({ rect: { x, y, w, h }, parts });
      }
    }
    const lay = (rect: SeatBox, seated: ImageData): void => {
      for (let row = 0; row < rect.h; row++) {
        const start = row * rect.w * 4;
        const target = ((rect.y - unit.y + row) * image.width + rect.x - unit.x) * 4;
        image.data.set(seated.data.subarray(start, start + rect.w * 4), target);
      }
    };
    for (const { rect, parts } of repairs) {
      // each part is whole by itself, whatever lies over it: the sheet answers for all of them or the ground is read
      const patches: { rect: SeatBox; seated: ImageData }[] = [];
      for (const part of parts) {
        const seated = await this.patch(part.id, part.rect);
        if (!seated) break;
        patches.push({ rect: part.rect, seated });
      }
      if (patches.length === parts.length) {
        for (const { rect, seated } of patches) lay(rect, seated);
        continue;
      }
      const seated = await this.bare(unit, rect);
      await this.shade(rect, seated);
      lay(rect, seated);
    }
    return repairs.length;
  }

  /** Whether the built picture of a unit shows a seat that is no longer so. A thing that only came to the land can wait until the ground is laid (`cameTo`). */
  needsRepair(unit: SeatUnit): boolean {
    for (const id of this.changed) {
      const before = this.land.built?.[id];
      if (before && meetsSeat(unit, before)) return true;
    }
    return false;
  }

  /** What stands on a unit and not in its built picture. */
  cameTo(unit: SeatUnit): SeatSource[] {
    return [...this.changed].flatMap((id) => {
      const source = this.sources.get(id);
      return source && !source.off && meetsSeat(unit, source, SEAT_REACH) ? [source] : [];
    });
  }

  art(key: string, image: ImageData): void {
    this.silhouettes.set(key, image);
  }

  /** Lets go of what was read, so that a failed read is asked for again. */
  forgetReads(): void {
    this.idle();
    this.seats.clear();
  }

  drop(unit: string): void {
    this.bareBoxes.delete(unit);
  }

  release(id: string): void {
    for (const boxes of this.bareBoxes.values()) boxes.delete(id);
  }

  keep(unit: SeatUnit, id: string, pixels: ImageData): void {
    let boxes = this.bareBoxes.get(unit.key);
    if (!boxes) this.bareBoxes.set(unit.key, boxes = new Map());
    boxes.set(id, pixels);
  }

  private read(u: SeatUnit): Promise<UnitRead> {
    let p = this.reads.get(u.key);
    if (!p) {
      p = readUnit(u, this.pictures);
      this.reads.set(u.key, p);
    }
    return p;
  }

  private async atlas(source: SeatSource): Promise<ImageData> {
    let pixels = this.silhouettes.get(source.art);
    if (!pixels) {
      let pending = this.atlases.get(source.art);
      if (!pending) {
        const packed = source.picture;
        if (packed) {
          let sheet = this.atlases.get(packed.file);
          if (!sheet) this.atlases.set(packed.file, sheet = this.pictures.read(packed.file));
          pending = sheet.then((image) => cropPixels(image, { x: 0, y: 0, w: image.width, h: image.height }, packed));
        } else pending = this.pictures.read(source.art);
        this.atlases.set(source.art, pending);
      }
      pixels = await pending;
    }
    return pixels;
  }

  private async sourceFoot(source: SeatSource): Promise<Seat | undefined> {
    const { data, width, height } = await this.atlas(source);
    const sw = source.sw ?? source.w;
    const sh = source.sh ?? source.h;
    const turn = source.turn;
    const pixelAt = (x: number, y: number): number => {
      let u = x / source.w, v = y / source.h;
      if (turn) {
        const dx = source.x + x + 0.5 - turn.left, dy = source.y + y + 0.5 - turn.top;
        u = (dx * turn.cos + dy * turn.sin) / turn.w;
        v = (dy * turn.cos - dx * turn.sin) / turn.h;
      }
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return -4;
      const col = Math.floor(u * sw);
      const px = source.sx + (source.flip ? sw - col - 1 : col);
      const py = source.sy + Math.floor(v * sh);
      return px < width && py < height ? (py * width + px) * 4 : -4;
    };
    const feet = footprintOfSeat(source, (x, y) => data[pixelAt(x, y) + 3] ?? 0);
    if (!feet.length) return undefined;
    const rows = feet.map(([, row]) => row);
    const top = Math.min(...rows);
    const footBox = {
      x: source.x + feet[0]![0], y: source.y + top,
      w: feet.at(-1)![0] - feet[0]![0] + 1, h: Math.max(...rows) - top + 1,
    };
    const slot = await this.slot(source.id);
    const reached = { x: footBox.x - SEAT_REACH, y: footBox.y - SEAT_REACH, w: footBox.w + 2 * SEAT_REACH, h: footBox.h + 2 * SEAT_REACH };
    const ground = slot?.covers(reached) ? slot.ground
      : seatGround(this.land, await Promise.all(this.land.units.filter((u) => meetsSeat(footBox, u, SEAT_REACH + 3)).map((u) => this.read(u))), this.heather);
    // Ground-only loose objects already keep their picture. Keep their existing joint and soil profile.
    if (source.movable && source.art.startsWith('sprite:') && !source.kitTint && source.rest !== 'rooted') {
      return makeSeat(source, feet, ground);
    }
    const planted = plantedGround(source, feet, ground, (column, row) => {
      const p = pixelAt(column, row);
      const green = data[p + 1]!;
      return data[p + 3]! >= 128 && green >= 75 && leafGreen(data[p]!, green, data[p + 2]!);
    });
    return makeSeat(source, feet, planted, (column, row) => {
      const p = pixelAt(column, row);
      return [data[p] ?? 0, data[p + 1] ?? 0, data[p + 2] ?? 0];
    });
  }

  private seat(source: SeatSource): Promise<Seat | undefined> {
    let pending = this.seats.get(source.id);
    if (!pending) {
      pending = this.sourceFoot(source);
      if (this.pictures === browserPictures && !this.land.built) pending = pending.catch(() => undefined);
      this.seats.set(source.id, pending);
    }
    return pending;
  }

  async shade(box: SeatBox, image: ImageData, unit?: SeatUnit): Promise<void> {
    const sources = [...this.sources.values()].filter((source) => {
      if (source.off) return false;
      if (!this.land.built || this.changed.has(source.id)) return meetsSeat(box, source, SEAT_REACH);
      const bounds = this.land.built[source.id];
      return bounds !== undefined && meetsSeat(box, bounds);
    });
    if (sources.length === 0) return;
    const shade = new Uint8Array(box.w * box.h);
    for (const source of sources) {
      const s = await this.seat(source);
      if (!s) continue;
      const rect = unit && source.movable && seatOverlap(unit, s);
      if (unit && rect) this.keep(unit, source.id, cropPixels(image, box, rect));
      stampSeat(box, shade, s);
    }
    shadeSeats(image.data, shade);
  }

  async tint(source: string, image: ImageData, wind?: readonly SeatWindFrame[]): Promise<void> {
    if (wind) {
      for (const { id, lean, k, x, y } of wind) {
        const pose = this.sources.get(id);
        if (!pose) continue;
        const seat = await this.seat(pose);
        if (!seat) continue;
        const pixels = await this.atlas(pose);
        let top = -1, foot = -1;
        for (let r = 0; r < pose.h; r++) {
          for (let c = 0; c < pose.w; c++) {
            if (pixels.data[((pose.sy + r) * pixels.width + pose.sx + c) * 4 + 3]! < 128) continue;
            if (top < 0) top = r;
            foot = r;
            break;
          }
        }
        tintSeat(image.data, image.width, x + lean, y, seat, (row) => leanRow(row, foot, Math.max(1, foot - top), k));
      }
      return;
    }
    for (const pose of this.sources.values()) {
      if (pose.art !== source) continue;
      const s = await this.seat(pose);
      if (!s) continue;
      const [x, y] = pose.tintAt ?? [pose.sx, pose.sy];
      tintSeat(image.data, image.width, x, y, s);
    }
  }

  async variant(source: SeatSource): Promise<SeatSkin | undefined> {
    const art = this.silhouettes.get(source.art);
    const tinted = art && await this.kitColour(source, art);
    return tinted ? { skin: tinted.skin, pair: await seatBitmaps(new ImageData(new Uint8ClampedArray(tinted.picture.data), tinted.picture.width, tinted.picture.height)) } : undefined;
  }

  async kitColour(source: SeatSource, art: ImageData): Promise<{ skin: string; picture: ImageData } | undefined> {
    const seat = await this.seat(source);
    if (!seat?.columns.some((c) => c.material !== 'grass')) return undefined;
    const { turn } = source;
    const columns = new Array<Seat['columns'][number]>(source.w);
    for (const column of seat.columns) columns[column.column] = column;
    const picture = { width: art.width, height: art.height, colorSpace: art.colorSpace, data: new Uint8ClampedArray(art.data) };
    let hash = 2166136261;
    let differs = false;
    for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) {
      const u = ((source.flip ? art.width - 1 - x : x) + 0.5) * (turn?.w ?? source.w) / art.width;
      const v = (y + 0.5) * (turn?.h ?? source.h) / art.height;
      const px = Math.floor(turn ? turn.left - source.x + u * turn.cos - v * turn.sin : u);
      const py = Math.floor(turn ? turn.top - source.y + u * turn.sin + v * turn.cos : v);
      const p = (y * art.width + x) * 4;
      const column = columns[px];
      if (column && py >= 0 && py < source.h) tintSeatPixel(picture.data, p, seat, column, column.row - py);
      for (let c = 0; c < 3; c++) {
        differs ||= picture.data[p + c] !== art.data[p + c];
        hash = Math.imul(hash ^ picture.data[p + c]!, 16777619);
      }
    }
    return differs ? { skin: (hash >>> 0).toString(16), picture } : undefined;
  }

  async bounds(source: SeatSource | undefined): Promise<SeatBox | undefined> {
    if (!source) return undefined;
    const known = this.isBaseline(source) && (this.land.built?.[source.id] ?? (await this.slot(source.id))?.box);
    return known || this.seat(source);
  }

  kept(unit: SeatUnit, id: string): ImageData | undefined {
    const old = this.bareBoxes.get(unit.key)?.get(id);
    return old && new ImageData(new Uint8ClampedArray(old.data), old.width, old.height);
  }

  async bare(unit: SeatUnit, box: SeatBox): Promise<ImageData> {
    const { ground } = await this.read(unit);
    return cropPixels(ground, unit, box);
  }
}
