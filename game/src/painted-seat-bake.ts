import type { GroundKinds } from './painted-kinds';
import type { ContactPoint } from '../../tools/src/seat/footprint';
import { plantsOf, type PaintedPlant } from './painted-grass-edge';
import { leanRow } from './painted-wind';
import { footprintOfSeat, makeSeat, meetsSeat, seatMaterial, seatOverlap, SEAT_REACH, shadeSeats, stampSeat, tintSeat, tintSeatPixel, type Seat, type SeatBox, type SeatGround, type SeatMaterial, type SeatPose } from './painted-seat';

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
  /** The live sprite swaps frames and needs its original texture. */
  keepFrame?: boolean;
}

export interface SeatLand {
  units: readonly SeatUnit[];
  kinds?: GroundKinds;
  heather: readonly PaintedPlant[];
  sources: readonly SeatSource[];
}

export interface SeatWindFrame {
  id: string;
  lean: number;
  k: number;
  x: number;
  y: number;
}

export type SeatRequest =
  | { seatLand: SeatLand }
  | { seatPicture: { request: number; source: string; layer: Blob | ImageBitmap; w: number; h: number; wind?: readonly SeatWindFrame[] } }
  | { seatArt: { art: string; bitmap: ImageBitmap } }
  | { seatChange: { id: string; off: boolean; source?: SeatSource; forget?: boolean } }
  | { seatDrop: string }
  | { seatSkip: string };

interface SeatSkin {
  skin: string;
  pair: [ImageBitmap, ImageBitmap];
}

export type SeatReply =
  | { seatPicture: { request: number; pair?: [ImageBitmap, ImageBitmap] } }
  | { seatPatch: { unit: string; x: number; y: number; bitmap: ImageBitmap } }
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

async function readUnit(unit: SeatUnit): Promise<UnitRead> {
  const [ground, image] = await Promise.all([
    seatPlate(unit),
    unit.mask ? seatBitmap(unit.mask).then((bitmap) => seatImage(bitmap, unit.w, unit.h)).catch(() => undefined) : undefined,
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

const MATERIALS: readonly SeatMaterial[] = ['grass', 'earth', 'sand', 'paving', 'water'];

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
  /** Neighbouring ground jobs share their reads until the land's first bakes are out. */
  private readonly firstGround: Set<string>;
  private readonly reads = new Map<string, Promise<UnitRead>>();
  private readonly atlases = new Map<string, Promise<ImageData>>();
  private readonly heather: (x: number, y: number) => boolean;

  constructor(readonly land: SeatLand) {
    this.firstGround = new Set(land.units.map(({ key }) => key));
    for (const source of land.sources) this.sources.set(source.id, source);
    this.heather = plantsOf(land.heather);
  }

  finishUnit(key: string): void {
    this.firstGround.delete(key);
  }

  idle(): void {
    if (this.firstGround.size) return;
    this.reads.clear();
    this.atlases.clear();
  }

  change({ id, off, source, forget }: { id: string; off: boolean; source?: SeatSource; forget?: boolean }): void {
    const old = this.sources.get(id);
    if (source || forget) this.seats.delete(id);
    if (forget) this.sources.delete(id);
    else if (source) this.sources.set(id, { ...source, off });
    else if (old) old.off = off;
  }

  art(key: string, image: ImageData): void {
    this.silhouettes.set(key, image);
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
      p = readUnit(u);
      this.reads.set(u.key, p);
    }
    return p;
  }

  private async atlas(source: SeatSource): Promise<ImageData> {
    let pixels = this.silhouettes.get(source.art);
    if (!pixels) {
      let pending = this.atlases.get(source.art);
      if (!pending) {
        pending = seatBitmap(source.art).then((bitmap) => seatImage(bitmap, bitmap.width, bitmap.height));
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
    const reads = await Promise.all(this.land.units.filter((u) => meetsSeat(source, u, SEAT_REACH + 3)).map((u) => this.read(u)));
    const ground = seatGround(this.land, reads, this.heather);
    // Ground-only loose objects already keep their picture. Keep their existing joint and soil profile.
    if (source.movable && source.art.startsWith('sprite:') && !source.kitTint && source.rest !== 'rooted') {
      return makeSeat(source, feet, ground);
    }
    const planted = plantedGround(source, feet, ground, (column, row) => {
      const p = pixelAt(column, row);
      const green = data[p + 1]!;
      return data[p + 3]! >= 128 && green >= 75 && leafGreen(data[p]!, green, data[p + 2]!);
    });
    return makeSeat(source, feet, planted);
  }

  private seat(source: SeatSource): Promise<Seat | undefined> {
    let pending = this.seats.get(source.id);
    if (!pending) {
      pending = this.sourceFoot(source).catch((error: unknown) => {
        console.warn(`painted: seat ${source.id} could not be read (${String(error)})`);
        return undefined;
      });
      this.seats.set(source.id, pending);
    }
    return pending;
  }

  async shade(box: SeatBox, image: ImageData, unit?: SeatUnit): Promise<void> {
    const sources = [...this.sources.values()].filter((s) => !s.off && meetsSeat(box, s, SEAT_REACH));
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
    const seat = art && await this.seat(source);
    if (!art || !seat?.columns.some((c) => c.material !== 'grass')) return undefined;
    const { turn } = source;
    const columns = new Array<Seat['columns'][number]>(source.w);
    for (const column of seat.columns) columns[column.column] = column;
    const picture = new ImageData(new Uint8ClampedArray(art.data), art.width, art.height);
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
    return differs ? { skin: (hash >>> 0).toString(16), pair: await seatBitmaps(picture) } : undefined;
  }

  async bounds(source: SeatSource | undefined): Promise<SeatBox | undefined> {
    return source && this.seat(source);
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
