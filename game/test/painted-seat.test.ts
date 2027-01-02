import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { SeatBake, type SeatSource } from '../src/painted-seat-bake';
import pieces from '../painted/valley-v1.pieces.json';
import heights from '../painted/valley-v1.heights.json';
import { footprintOfSeat, makeSeat, seatMaterial, tintSeat, type Seat, type SeatGround, type SeatPose } from '../src/painted-seat';

const ground = (material: ReturnType<SeatGround['material']>): SeatGround => ({
  material: () => material,
  rgb: () => [180, 136, 100],
});

const rock: SeatPose = { id: 'rock', kind: 'rock', x: 22, y: 30, w: 8, h: 8, rest: 'round' };
const alpha = (x: number, y: number) => x > 0 && x < 7 && y > 0 && y < 7 ? 255 : 0;

describe('painted ground seats', () => {
  it.each([
    ['215', 'e10ce596eb80'],
    ['227', '4485316644fb'],
    ['240', 'fb2f02aae101'],
  ] as const)('leaves the west-bank crown %s in the air even with a painted foot line', (index, id) => {
    expect(pieces.pieces[index]).toBe(id);
    const footLine = heights.pieces[id].foot_line as [number, number][][];
    const lastRow = Math.max(...footLine.flat().map(([, y]) => y));
    expect(footprintOfSeat({ ...rock, id: 'grounded', w: 64, h: lastRow + 1, footLine }, () => 255).length).toBeGreaterThan(0);
    expect(footprintOfSeat({ ...rock, id, w: 64, h: lastRow + 1, footLine }, () => 255)).toEqual([]);
  });

  it('reads materials under individual columns, with heather treated as grass', () => {
    expect(seatMaterial('s', true, [222, 180, 110])).toBe('paving');
    expect(seatMaterial('e', false, [222, 180, 110])).toBe('sand');
    expect(seatMaterial('g', true, [150, 140, 75])).toBe('grass');
    expect(seatMaterial('g', false, [150, 140, 75])).toBe('earth');
    expect(seatMaterial('s', false, [150, 140, 75], true)).toBe('grass');
    const mixed: SeatGround = { ...ground('earth'), material: (x) => x % 2 ? 'grass' : 'earth' };
    const seat = makeSeat(rock, footprintOfSeat(rock, alpha), mixed)!;
    const art = new Uint8ClampedArray(rock.w * rock.h * 4).fill(255);
    tintSeat(art, rock.w, 0, 0, seat);
    for (const c of seat.columns) {
      const p = (c.row * rock.w + c.column) * 4;
      expect(art[p] === 255).toBe(c.material === 'grass');
      expect(art[p + 3]).toBe(255);
    }
  });

  it('keeps grass to its joint and bounds every change by 18 art pixels', () => {
    const feet = footprintOfSeat(rock, alpha);
    for (const material of ['grass', 'earth', 'sand', 'paving'] as const) {
      const s = makeSeat(rock, feet, ground(material))!;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const k = y * s.w + x;
        if (s.shade[k]) expect(feet.some(([fx, fy]) => Math.hypot(x + s.x - rock.x - fx, y + s.y - rock.y - fy) <= 18)).toBe(true);
        if (material === 'grass') expect(s.soil[k]).toBe(0);
      }
      for (const [x, y] of feet) {
        const immediatelyBelow = (rock.y + y + 1 - s.y) * s.w + rock.x + x - s.x;
        expect(s.shade[immediatelyBelow]).toBeGreaterThanOrEqual(25);
      }
    }
  });
});

it.each([false, true])('tints source pixels at three times the draw resolution (turned: %s)', async (turned) => {
  class Pixels {
    readonly data: Uint8ClampedArray;
    readonly width: number;
    readonly height: number;
    constructor(data: number | Uint8ClampedArray, width: number, height?: number) {
      this.width = typeof data === 'number' ? data : width;
      this.height = height ?? width;
      this.data = typeof data === 'number' ? new Uint8ClampedArray(data * width * 4) : data;
    }
  }
  vi.stubGlobal('ImageData', Pixels);
  vi.stubGlobal('createImageBitmap', (image: Pixels) => Promise.resolve(image));
  try {
    const bake = new SeatBake({ units: [], heather: [], sources: [] });
    const turn = turned ? { left: 8, top: 0, w: 8, h: 8, cos: 0, sin: 1 } : undefined;
    const source: SeatSource = { ...rock, x: 0, y: 0, art: 'rock', sx: 0, sy: 0, flip: turned, turn };
    const seat = makeSeat(source, footprintOfSeat(source, () => 255), ground('paving'))!;
    vi.spyOn(bake as unknown as { seat(source: SeatSource): Promise<Seat> }, 'seat').mockResolvedValue(seat);
    const image = new Pixels(24, 24);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data.set([65 + i / 4 % 43, 100 + i / 4 % 59, 80 + i / 4 % 67, i % 28 === 0 ? 127 : 255], i);
    }
    bake.art(source.art, image as ImageData);
    const variant = await bake.variant(source);
    expect(variant).toBeDefined();
    const result = (variant!.pair[1] as unknown as Pixels).data;
    let tinted = 0, untouched = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const col = Math.floor(turned ? (23 - y) / 3 : x / 3);
      const row = Math.floor(turned ? (23 - x) / 3 : y / 3);
      const at = (y * 24 + x) * 4;
      const own = image.data.slice(at, at + 4);
      const drawn = new Uint8ClampedArray(8 * 8 * 4);
      const pixel = (row * 8 + col) * 4;
      drawn.set(own, pixel);
      tintSeat(drawn, 8, 0, 0, seat);
      const expected = drawn.subarray(pixel, pixel + 4);
      if (expected.some((channel, c) => channel !== own[c])) tinted++;
      else untouched++;
      expect(result.subarray(at, at + 4), `source pixel ${x},${y}`).toEqual(expected);
    }
    expect(tinted).toBeGreaterThan(0);
    expect(untouched).toBeGreaterThan(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each(['plate', 'piece'] as const)('keeps a planted wall foot run and its flowers intact (%s)', async (plants) => {
  const source: SeatSource = {
    id: 'wall', kind: 'ruin', rest: 'standing', x: 20, y: 20, w: 12, h: 6,
    art: 'wall', sx: 0, sy: 0, footLine: [[[0, 5], [11, 5]]],
  };
  const unit = { key: 'unit', ground: 'ground', x: 0, y: 0, w: 56, h: 48 };
  const plate = { width: unit.w, height: unit.h, data: new Uint8ClampedArray(unit.w * unit.h * 4) } as ImageData;
  const art = { width: source.w, height: source.h, data: new Uint8ClampedArray(source.w * source.h * 4) } as ImageData;
  for (let p = 0; p < plate.data.length; p += 4) plate.data.set([180, 136, 100, 255], p);
  for (let p = 0; p < art.data.length; p += 4) art.data.set([178, 163, 134, 255], p);
  art.data.set([255, 251, 255, 255], (5 * source.w + 5) * 4);
  art.data.set([252, 203, 216, 255], (4 * source.w + 7) * 4);
  if (plants === 'plate') plate.data.set([122, 137, 51, 255], (26 * unit.w + 24) * 4);
  else art.data.set([165, 178, 158, 255], (5 * source.w + 6) * 4);
  const original = art.data.slice();
  const bake = new SeatBake({ units: [unit], heather: [], sources: [source] });
  vi.spyOn(bake as unknown as { read(): Promise<{ unit: typeof unit; ground: ImageData }> }, 'read').mockResolvedValue({ unit, ground: plate });
  bake.art(source.art, art);
  const seat = await bake.bounds(source) as Seat;
  expect(seat.columns.map(c => c.material)).toEqual(Array(12).fill('grass'));
  expect(seat.soil.some(Boolean)).toBe(false);
  expect(seat.shade.some(Boolean)).toBe(true);
  await bake.tint(source.art, art);
  expect(art.data).toEqual(original);
  const drop = { ...source, id: 'sprite:1', art: 'sprite:item', movable: true };
  bake.art(drop.art, art);
  const dropSeat = await bake.bounds(drop) as Seat;
  expect(dropSeat.columns.map(c => c.material)).toEqual(Array(12).fill('earth'));
});

it('keeps the drawn edge of a built step on paving, and seats the rest of the house as any foot', async () => {
  const [w, h] = [64, 10];
  const stone = [180, 158, 147];
  const grass = [146, 121, 44];
  const timber = [124, 72, 36];
  /** From the left: a boulder that runs off the picture, grass, a footing stone between tufts, grass, a step of 18, grass, timber. */
  const colourOf = (x: number) => x < 12 ? stone : x < 16 ? grass : x < 20 ? stone : x < 24 ? grass : x < 42 ? stone : x < 48 ? grass : timber;
  const step = Array.from({ length: 18 }, (_, i) => 24 + i);
  const drawn = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // the bottom row of the step is its dark edge line; one column of it has no foot at all
    const colour = y === h - 1 && step.includes(x) ? [45, 30, 22] : colourOf(x);
    drawn.set([...colour, x === 33 ? 0 : 255], (y * w + x) * 4);
  }
  const unit = { key: 'unit', ground: 'ground', x: 0, y: 0, w: 104, h: 48 };
  const plate = { width: unit.w, height: unit.h, data: new Uint8ClampedArray(unit.w * unit.h * 4) } as ImageData;
  for (let p = 0; p < plate.data.length; p += 4) plate.data.set([170, 140, 95, 255], p);
  const seated = async (kind: string) => {
    const source: SeatSource = { id: 'front', kind, rest: 'standing', x: 20, y: 20, w, h, art: kind, sx: 0, sy: 0 };
    const paved = { format: 1 as const, scene: 'test', cell: 200, rows: ['s'] };
    const bake = new SeatBake({ units: [unit], kinds: paved, heather: [], sources: [source] });
    vi.spyOn(bake as unknown as { read(): Promise<{ unit: typeof unit; ground: ImageData }> }, 'read').mockResolvedValue({ unit, ground: plate });
    const art = { width: w, height: h, data: drawn.slice() } as ImageData;
    bake.art(kind, art);
    const seat = await bake.bounds(source) as Seat;
    await bake.tint(kind, art);
    return { seat, art: art.data };
  };
  const house = await seated('house');
  const barrel = await seated('barrel');
  const column = (art: Uint8ClampedArray, x: number) => Array.from({ length: h }, (_, y) => [...art.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)]);
  expect(house.seat.columns.every((c) => c.material === 'paving')).toBe(true);
  for (let x = 0; x < w; x++) {
    if (x === 33) continue;
    expect(column(barrel.art, x), `column ${x} takes a seat`).not.toEqual(column(drawn, x));
    expect(column(house.art, x), `column ${x} of the house`).toEqual(column(step.includes(x) ? drawn : barrel.art, x));
  }
  // the contact shade and the soil under the step stay
  expect(house.seat.shade).toEqual(barrel.seat.shade);
  expect(house.seat.soil).toEqual(barrel.seat.soil);
});

it.each([
  ['a gap of 5 between two plants', 30, [0, 29], []],
  ['the last 5 past a plant', 18, [0], []],
  ['a long bare foot past a plant', 30, [0], Array.from({ length: 17 }, (_, i) => i + 13)],
] as const)('a planted foot has no notch of soil: %s', async (_name, w, leaves, soil) => {
  const source: SeatSource = { id: 'log', kind: 'log_mossy', rest: 'lying', x: 20, y: 20, w, h: 6, art: 'log', sx: 0, sy: 0 };
  const unit = { key: 'unit', ground: 'ground', x: 0, y: 0, w: 72, h: 48 };
  const plate = { width: unit.w, height: unit.h, data: new Uint8ClampedArray(unit.w * unit.h * 4) } as ImageData;
  const art = { width: w, height: 6, data: new Uint8ClampedArray(w * 6 * 4) } as ImageData;
  for (let p = 0; p < plate.data.length; p += 4) plate.data.set([230, 190, 110, 255], p);
  for (let p = 0; p < art.data.length; p += 4) art.data.set([90, 60, 40, 255], p);
  for (const x of leaves) art.data.set([60, 120, 40, 255], (5 * w + x) * 4);
  const bake = new SeatBake({ units: [unit], heather: [], sources: [source] });
  vi.spyOn(bake as unknown as { read(): Promise<{ unit: typeof unit; ground: ImageData }> }, 'read').mockResolvedValue({ unit, ground: plate });
  bake.art(source.art, art);
  const seat = await bake.bounds(source) as Seat;
  expect(seat.columns).toHaveLength(w);
  expect(seat.columns.filter((c) => c.material !== 'grass').map((c) => c.column)).toEqual(soil);
});

it.each([
  ['tree_oak', 'rooted', [187, 139, 65], [25, 32, 15]],
  ['rock', 'embedded', [142, 122, 33], [74, 68, 22]],
] as const)('borrows earth hue without outlining a %s foot', (kind, rest, borrowed, ink) => {
  const pose = { ...rock, kind, rest };
  const seat = makeSeat(pose, footprintOfSeat(pose, alpha), { ...ground('earth'), rgb: () => borrowed })!;
  const art = new Uint8ClampedArray(pose.w * pose.h * 4);
  const pixel = (seat.columns[0]!.row * pose.w + seat.columns[0]!.column) * 4;
  art.set([...ink, 255], pixel);
  tintSeat(art, pose.w, 0, 0, seat);
  const sum = (rgb: ArrayLike<number>) => rgb[0]! + rgb[1]! + rgb[2]!;
  expect(sum(art.subarray(pixel, pixel + 3))).toBeLessThanOrEqual(Math.min(sum(borrowed), sum(ink) + 36));
  expect(art[pixel]).toBeGreaterThan(art[pixel + 1]!);
});

it.each(['bandage', 'stone-blade'])('softens the %s soil ring only on sand and keeps its joint', (kind) => {
  const pose: SeatPose = { ...rock, id: 'sprite:1', kind, rest: 'standing' };
  const feet = footprintOfSeat(pose, alpha);
  const sand = makeSeat(pose, feet, ground('sand'))!;
  const earth = makeSeat(pose, feet, ground('earth'))!;
  const paving = makeSeat(pose, feet, ground('paving'))!;
  expect(Math.max(...sand.soil)).toBeLessThanOrEqual(6);
  expect(sand.soil.some(Boolean)).toBe(true);
  expect(earth.soil).toEqual(paving.soil);
  expect(Math.max(...earth.soil)).toBeGreaterThan(6);
  for (const [x, y] of feet) {
    const at = (pose.y + y + 1 - sand.y) * sand.w + pose.x + x - sand.x;
    expect(sand.shade[at]).toBe(earth.shade[at]);
  }
});


const painted = readFileSync(new URL('../src/painted.ts', import.meta.url), 'utf8');

it('keeps the bowl post on its own texture for both motion settings and still seats its foot', () => {
  const world = readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8');
  const post = world.slice(world.indexOf('const bowl = burnBowl'), world.indexOf('// the buildings the player uses light'));
  expect(post).toMatch(/if \(bowl\) \{[^}]*img\.setData\('seatKeepFrame', true\)/s);
  expect(post).toContain('if (!pivot && !placed.tuft)');
  expect(post).toContain('if (!app.painted?.hasBuiltKitSeat(placed.id)) app.painted?.seatSprite(img)');
  expect(painted).toContain("const keepFrame = !!sprite.getData('seatKeepFrame')");
  const worker = readFileSync(new URL('../src/grass-bake-worker.ts', import.meta.url), 'utf8');
  expect(worker).toMatch(/if \(!seats \|\| !source\.kitTint \|\| seats\.isBuilt\(source\) \|\| source\.keepFrame/);
});

it('reads the dressed bark again when an already seated prop changes texture', () => {
  const kit = painted.slice(painted.indexOf('private lightKit()'), painted.indexOf('private lineUpTrees()'));
  expect(kit).toMatch(/if \(!this\.wearCut\(o\) && !trees\.has\(o\)\) \{\s+const was = unseatedKey\(o\.texture\.key\);\s+this\.bark\?\.dress\(o\);\s+if \(unseatedKey\(o\.texture\.key\) !== was && this\.seatsOfSprite\.get\(o\)\?\.at !== undefined\) this\.seatSprite\(o\);/);
});

it('releases old tinted textures on a placement change or destroy, after their last wearer', () => {
  const seat = painted.slice(painted.indexOf('  seatSprite('), painted.indexOf('  private wearBuiltKitSeat('));
  expect(seat).toContain('this.seatSprite(sprite, false, true)');
  expect(seat.match(/this\.releaseSeatSkin\(entry\);/g)).toHaveLength(2);
  const release = painted.slice(painted.indexOf('  private releaseSeatSkin('), painted.indexOf('  private readonly seatWaiting'));
  expect(release).toMatch(/if \(users > 1\) \{[^}]*this\.seatSkins\.set\(name, users - 1\);[^}]*return;/s);
  expect(release).toContain('this.dropSeatSkin(name)');
});

it('releases ground reads and atlases as soon as the worker is idle', async () => {
  const units = ['first', 'failed', 'last'].map((key, x) => ({ key, x, y: 0, w: 1, h: 1, ground: key }));
  const bake = new SeatBake({ units, sources: [], heather: [] });
  const source: SeatSource = { ...rock, art: 'sheet', sx: 0, sy: 0 };
  const { reads, atlases } = bake as unknown as { reads: Map<string, unknown>; atlases: Map<string, unknown> };
  const access = bake as unknown as { read: (unit: typeof units[number]) => Promise<unknown>; atlas: (source: SeatSource) => Promise<ImageData> };
  const fetchImage = vi.fn(async () => ({ ok: true, blob: async () => new Blob() }));
  vi.stubGlobal('fetch', fetchImage);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close: () => undefined }));
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() {
      return { drawImage: () => undefined, getImageData: () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }) };
    }
  });
  const pictures = () => Promise.all([access.read(units[0]!), access.atlas(source)]);
  try {
    const [read, atlas] = await pictures();
    const [keptRead, keptAtlas] = await pictures();
    expect(keptRead).toBe(read);
    expect(keptAtlas).toBe(atlas);
    expect(fetchImage).toHaveBeenCalledTimes(2);
    bake.idle();
    expect(reads.size + atlases.size).toBe(0);
    const [freshRead, freshAtlas] = await pictures();
    expect(freshRead).not.toBe(read);
    expect(freshAtlas).not.toBe(atlas);
    expect(fetchImage).toHaveBeenCalledTimes(4);
  } finally {
    vi.unstubAllGlobals();
  }
});
