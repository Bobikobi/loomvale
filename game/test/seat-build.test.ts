import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readFindSeats, readKitSeatArt, readSeatPixels, readValleySeatInputs, seatRevisions, valleySeatGround, valleySeatPictures, writeSeatPixels } from '../../tools/src/seat-build';
import { stoneSpots } from '@game/kernel';
import { describe, expect, it, vi } from 'vitest';
import { BOWL_FLAMES } from '../src/bowl-flames';
import { growthPose } from '../src/growth';
import { findSeatId, stoneSeatId } from '../src/kit-placement';
import { drawingAt } from '../src/nodedrawing';
import { valleyKitSeats } from '../src/painted-kit-seats';
import { meetsSeat, seatOverlap, SEAT_REACH, type SeatBox } from '../src/painted-seat';
import { seatedObject } from '../src/painted-seat-land';
import { SeatBake, type SeatChange, type SeatLand, type SeatSource, type SeatUnit } from '../src/painted-seat-bake';

const unit: SeatUnit = { key: 'ground', ground: 'bare', x: 0, y: 0, w: 80, h: 60 };
const oak: SeatSource = { id: 'oak', kind: 'oak', rest: 'rooted', art: 'oak', sx: 0, sy: 0, x: 22, y: 20, w: 8, h: 12, movable: true };
const pixels = (w: number, h: number): ImageData => new ImageData(new Uint8ClampedArray(w * h * 4).fill(180), w, h);
const stubImageData = () => vi.stubGlobal('ImageData', class {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly colorSpace = 'srgb';
  constructor(data: Uint8ClampedArray | number, width: number, height?: number) {
    this.width = typeof data === 'number' ? data : width;
    this.height = height ?? width;
    this.data = typeof data === 'number' ? new Uint8ClampedArray(data * width * 4) : data;
  }
});

describe('built seats', () => {
  it('lays no seat for a tree taken out of the land for good', () => {
    const ids = { scene: 'x', pieces: { 4: 'aaaaaaaaaaaa', 5: 'bbbbbbbbbbbb' } } as unknown as Parameters<typeof seatedObject>[0];
    const blocks = { format: 'loomvale-painted-blocks/1', scene: 'x', lines: [], gone: { pieces: ['aaaaaaaaaaaa'], feet: [], why: '' } } as const;
    const seated = seatedObject(ids, blocks as unknown as Parameters<typeof seatedObject>[1]);
    expect([4, 5, 6].map(seated)).toEqual([false, true, true]);
    expect(seatedObject(ids, undefined)(4)).toBe(true);
  });

  it('ignores 170 unchanged placements in the worker before any pixels are requested', async () => {
    const sources = Array.from({ length: 170 }, (_, i) => ({ ...oak, id: `oak:${i}` }));
    const worker = { onmessage: (_event: MessageEvent) => undefined as void, postMessage: vi.fn() };
    vi.resetModules();
    vi.stubGlobal('self', worker);
    const sent = (data: unknown) => worker.onmessage(new MessageEvent('message', { data }));
    try {
      const { SeatBake: WorkerBake } = await import('../src/painted-seat-bake');
      const change = vi.spyOn(WorkerBake.prototype, 'change');
      const bounds = vi.spyOn(WorkerBake.prototype, 'bounds');
      await import('../src/grass-bake-worker');
      sent({ seatLand: { units: [unit], sources, heather: [], built: {} } });
      for (const source of sources) sent({ seatChange: { id: source.id, source: { ...source }, off: false } });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(change).not.toHaveBeenCalled();
      expect(bounds).not.toHaveBeenCalled();
      expect(worker.postMessage).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('repairs eight overlapping felled feet on bare pixels before ground is published', async () => {
    stubImageData();
    try {
      const plate = vi.fn(async () => pixels(unit.w, unit.h));
      const next = { ...unit, key: 'next', ground: 'next', x: unit.w };
      const fell = Array.from({ length: 8 }, (_, i) => ({ ...oak, id: `oak:${i}`, x: oak.x + i * 2 }));
      const nearby = { ...oak, id: 'nearby', x: oak.x + 3 };
      const land = { units: [unit, next], sources: [nearby, ...fell], heather: [] };
      const bake = new SeatBake(land, { read: async () => pixels(oak.w, oak.h), plate });
      const original = pixels(unit.w, unit.h);
      await bake.shade(unit, original);
      expect(original.data).not.toEqual(pixels(unit.w, unit.h).data);
      const bounds = await Promise.all(land.sources.map(async (source) => [source.id, (await bake.bounds(source))!] as const));
      const load = new SeatBake({ ...land, built: Object.fromEntries(bounds) }, { read: async () => pixels(oak.w, oak.h), plate });
      expect(await load.repair(unit, original)).toBe(0);
      plate.mockClear();
      for (const source of fell) load.change({ id: source.id, off: true });
      expect(load.needsRepair(next)).toBe(false);
      expect(await load.repair(unit, original)).toBe(1);
      expect(plate).toHaveBeenCalledTimes(1);
      expect(plate).toHaveBeenCalledWith(unit);
      const expected = pixels(unit.w, unit.h);
      const reference = new SeatBake({ ...land, sources: [nearby] }, { read: async () => pixels(oak.w, oak.h), plate });
      await reference.shade(unit, expected);
      expect(original.data).toEqual(expected.data);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

const publicDir = resolve(import.meta.dirname, '../public');
const land = join(publicDir, 'painted/valley-v1');
const grass = join(publicDir, 'real-grass/valley-v1');
const valleyAvailable = existsSync(join(land, 'woods.png')) && existsSync(join(grass, 'ground-0-0.webp'));

async function buildValley() {
  const inputs = await readValleySeatInputs(land);
  const { raw, scene, cuts, rests, trees, kinds } = inputs;
  const { sources, units, pictures } = valleySeatGround(inputs, land, grass);
  const rendered = new Map<string, ImageData>();
  const manifest = await valleySeatPictures(land, grass, async (file, picture) => { rendered.set(file, picture); });
  const fresh = valleyKitSeats(raw, scene, cuts, rests, trees);
  const baseline: SeatLand = {
    units, kinds, sources: [...sources, ...Object.values(manifest.kit ?? {}).map(({ source }) => source)],
    heather: [], built: manifest.bounds, bare: manifest.bare,
  };
  return { inputs, units, pictures, rendered, manifest, fresh, baseline, finds: await readFindSeats(land, inputs) };
}
let valley: ReturnType<typeof buildValley> | undefined;
const builtValley = () => valley ??= buildValley();

it.runIf(valleyAvailable)('uses the built valley for a fresh load and repairs only eight saved oak sites', async () => {
  const { inputs: { raw, scene, cuts, rests, trees }, units, pictures, rendered, manifest, fresh, baseline } = await builtValley();
  const worker = { onmessage: (_event: MessageEvent) => undefined as void, postMessage: vi.fn() };
  const send = (data: unknown) => worker.onmessage(new MessageEvent('message', { data }));
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  vi.resetModules();
  vi.stubGlobal('self', worker);
  stubImageData();
  try {
    const { SeatBake: WorkerBake } = await import('../src/painted-seat-bake');
    const change = vi.spyOn(WorkerBake.prototype, 'change');
    const bounds = vi.spyOn(WorkerBake.prototype, 'bounds');
    const hasChange = vi.spyOn(WorkerBake.prototype, 'hasChange');
    const footprint = vi.spyOn(WorkerBake.prototype as unknown as {
      sourceFoot(source: SeatSource): Promise<unknown>;
    }, 'sourceFoot');
    await import('../src/grass-bake-worker');
    const registrations = fresh.map(({ source }) => source);
    // what a fresh game once sent after the build: the fires and bowls, what keeps hours, the loose stones
    const ids = new Set(registrations.map(({ id }) => id));
    const fires = raw.map.props.flatMap((p, i) => !p.hazard && (p.fire || BOWL_FLAMES[p.sprite]) ? [`sprite:prop:${p.id ?? p.sprite}#${i}`] : []);
    const hours = Object.entries(raw.instances).flatMap(([id, inst]) => raw.resources[inst.source]?.hours ? [`sprite:resource:${id}`] : []);
    expect([fires, hours].map((list) => list.filter((id) => ids.has(id)).length)).toEqual([4, 17]);
    expect(stoneSpots(raw).filter(({ x, y }) => !ids.has(stoneSeatId(x, y)))).toEqual([]);
    send({ seatLand: baseline });
    for (const source of registrations) send({ seatChange: { id: source.id, source, off: false } });
    await flush();
    const freshBake = hasChange.mock.instances[0] as SeatBake;
    expect(units.map((unit) => freshBake.needsRepair(unit))).toEqual([false, false, false, false]);
    expect(change.mock.calls.map(([{ id }]) => id)).toEqual([]);
    expect(bounds).not.toHaveBeenCalled();
    expect(footprint).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();

    const repairPictures = { ...pictures, read: async (file: string) => rendered.get(file) ?? pictures.read(file) };
    const builtUnit = (unit: SeatUnit) => {
      const before = rendered.get(manifest.files[unit.ground]!)!;
      return { before, after: new ImageData(new Uint8ClampedArray(before.data), before.width, before.height) };
    };
    const madeSeats = async () => (await Promise.all(footprint.mock.results.map(({ value }) => value))).filter(Boolean).length;

    const oaks = Object.entries(raw.instances).filter(([id, inst]) => raw.resources[inst.source]?.growth
      && registrations.some((source) => source.id === `sprite:resource:${id}`));
    const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    const cluster = oaks.map(([, centre]) => {
      const near = [...oaks].sort(([, a], [, b]) => distance(a, centre) - distance(b, centre)).slice(0, 8);
      return { near, radius: distance(near[7]![1], centre) };
    }).sort((a, b) => a.radius - b.radius)[0]!.near;
    const tick = 1000;
    const felledLooks = (trees: typeof oaks) => new Map(trees.map(([id, inst]) => {
      const r = raw.resources[inst.source]!;
      const node = { draws: 1, regrowFrom: tick, readyAt: tick + r.growth_days! * raw.params.day_length_ms };
      return [id, growthPose(r, node, tick, drawingAt(raw, id)!, false)!.sprite];
    }));
    const saved = valleyKitSeats(raw, scene, cuts, rests, trees, { tick, nodeLooks: felledLooks(cluster) });
    const felled = new Set(cluster.map(([id]) => `sprite:resource:${id}`));
    const stumps = saved.filter(({ source }) => felled.has(source.id));
    expect(stumps).toHaveLength(8);
    expect(stumps.every(({ source }) => source.kind.includes('stump'))).toBe(true);

    // Keep the real worker's state and handler. Supply the exported pictures directly in Node.
    send({ seatLand: baseline });
    change.mockClear();
    hasChange.mockClear();
    footprint.mockClear();
    for (const { source } of saved) send({ seatChange: { id: source.id, source, off: false } });
    await flush();
    expect(new Set(change.mock.calls.map(([{ id }]) => id))).toEqual(felled);
    expect(change).toHaveBeenCalledTimes(8);
    const bake = hasChange.mock.instances[0] as SeatBake;
    const art = await readKitSeatArt(land, scene.id, stumps);
    Object.assign(bake, { pictures: repairPictures, sheet: Promise.resolve(rendered.get(manifest.bare!.file)) });
    const fromSheet = vi.spyOn(bake as unknown as { patch(id: string, rect: SeatBox): Promise<unknown> }, 'patch');
    for (const [key, picture] of art) bake.art(key, picture);
    const affected: SeatBox[] = [...felled].map((id) => manifest.bounds[id]!);
    for (const { source } of stumps) {
      const box = await bake.bounds(source);
      if (box) affected.push(box);
    }
    const repairCounts: number[] = [];
    const repaired = [];
    for (const unit of units) {
      const pair = builtUnit(unit);
      repairCounts.push(await bake.repair(unit, pair.after));
      repaired.push({ unit, ...pair });
    }
    const sheetRepairs = (await Promise.all(fromSheet.mock.results.map(({ value }) => value))).filter(Boolean).length;
    expect(sheetRepairs).toBeGreaterThan(0);
    console.info('Eight felled oaks', { rectangles: repairCounts, fromTheSheet: sheetRepairs });
    expect(footprint.mock.calls.filter(([source]) => felled.has(source.id))).toHaveLength(felled.size);
    expect(await madeSeats()).toBeGreaterThanOrEqual(felled.size);
    let neighbours = 0;
    for (const { unit, before, after } of repaired) {
      const real = await pictures.plate(unit);
      await bake.shade(unit, real);
      expect(Buffer.from(after.data).equals(Buffer.from(real.data))).toBe(true);
      for (const [id, box] of Object.entries(manifest.bounds)) {
        if (felled.has(id) || affected.some((changed) => meetsSeat(changed, box))) continue;
        if (box.x < unit.x || box.y < unit.y || box.x + box.w > unit.x + unit.w || box.y + box.h > unit.y + unit.h) continue;
        neighbours++;
        for (let y = box.y; y < box.y + box.h; y++) {
          const at = ((y - unit.y) * unit.w + box.x - unit.x) * 4;
          expect(Buffer.from(after.data.subarray(at, at + box.w * 4)).equals(Buffer.from(before.data.subarray(at, at + box.w * 4)))).toBe(true);
        }
      }
    }
    // The closest cluster crosses stream seams. Each repair stays inside its unit.
    expect(repairCounts.map(Boolean)).toEqual(units.map((u) => affected.some((box) => meetsSeat(u, box))));
    expect(neighbours).toBeGreaterThan(0);

    if (process.env.SEAT_REPAIR_TIMING === '1') {
      const ids = new Set(oaks.map(([id]) => `sprite:resource:${id}`));
      const allFelled = valleyKitSeats(raw, scene, cuts, rests, trees, { tick, nodeLooks: felledLooks(oaks) });
      const byUnit = new Map(units.map((part) => [part, allFelled.filter(({ source }) => {
        const before = manifest.bounds[source.id];
        if (!ids.has(source.id) || !before) return false;
        const affectedParts = units.filter((unit) => meetsSeat(unit, before) || meetsSeat(unit, source, SEAT_REACH));
        return affectedParts.length === 1 && affectedParts[0] === part;
      })]));
      // the part with the most oaks whose repairs stay inside it: a saved game can fell no more there
      const [part, candidates] = [...byUnit].sort(([, x], [, y]) => y.length - x.length)[0]!;
      const changes = candidates.slice(0, 8);
      const stumpArt = await readKitSeatArt(land, scene.id, changes);
      expect(changes.length).toBeGreaterThan(1);
      const readings = new Map(await Promise.all(units.filter((unit) => unit.mask).map(async ({ mask }) => [mask!, await pictures.read(mask!)] as const)));
      const plates = new Map(await Promise.all(units.filter((unit) => unit !== part).map(async (unit) => [unit.key, await pictures.plate(unit)] as const)));
      const reads: number[] = [];
      const repairs: Record<'sheet' | 'whole', number[]> = { sheet: [], whole: [] };
      for (let run = 0; run < 5; run++) for (const way of ['whole', 'sheet'] as const) {
        const readStart = performance.now();
        plates.set(part.key, await pictures.plate(part));
        if (way === 'whole') reads.push(performance.now() - readStart);
        const sample = new SeatBake(way === 'sheet' ? baseline : { ...baseline, bare: undefined }, {
          plate: async (unit) => plates.get(unit.key)!,
          read: async (file) => readings.get(file) ?? repairPictures.read(file),
        });
        for (const [key, picture] of stumpArt) sample.art(key, picture);
        for (const { source } of changes) sample.change({ id: source.id, source, off: false });
        expect(units.filter((unit) => sample.needsRepair(unit))).toEqual([part]);
        const { after } = builtUnit(part);
        const start = performance.now();
        const rects = await sample.repair(part, after);
        repairs[way].push(performance.now() - start);
        expect(rects).toBeGreaterThan(0);
      }
      const median = (times: number[]) => [...times].sort((a, b) => a - b)[2]!;
      console.info('Saved part timing in ms', { part: part.key, felled: changes.length, reads, repairs, readMedian: median(reads), sheetMedian: median(repairs.sheet), wholeMedian: median(repairs.whole) });
    }
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
}, 120_000);

it.runIf(valleyAvailable)('repairs a changed seat from the small sheet as it does from the whole grounds, pixel for pixel', async () => {
  const { inputs: { scene }, units, pictures, rendered, manifest, fresh, finds, baseline } = await builtValley();
  stubImageData();
  try {
    const { file, at } = manifest.bare!;
    const sheetOnly = new SeatBake(baseline, {
      plate: async (unit) => { throw new Error(`a repair read the whole ground ${unit.key}`); },
      read: async (asked) => {
        if (asked !== file) throw new Error(`a repair read ${asked}`);
        return rendered.get(asked)!;
      },
    });
    // the grounds and the sheets are decoded once for the whole test
    const decoded = new Map<string, Promise<ImageData>>();
    const once = (key: string, read: () => Promise<ImageData>) => {
      if (!decoded.has(key)) decoded.set(key, read());
      return decoded.get(key)!;
    };
    const wholePictures = {
      plate: (unit: SeatUnit) => once(unit.key, () => pictures.plate(unit)),
      read: (asked: string) => once(asked, async () => rendered.get(asked) ?? pictures.read(asked)),
    };
    const whole = new SeatBake({ ...baseline, bare: undefined }, wholePictures);
    const looks = fresh.flatMap(({ looks }) => looks ?? []);
    for (const [key, picture] of await readKitSeatArt(land, scene.id, looks)) for (const bake of [sheetOnly, whole]) bake.art(key, picture);
    for (const { source, picture } of finds) for (const bake of [sheetOnly, whole]) bake.art(source.art, picture as ImageData);
    const grounds = units.map((unit) => ({ unit, ground: rendered.get(manifest.files[unit.ground]!)! }));
    const copy = (image: ImageData) => new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    const same = (a: ImageData, b: ImageData) => Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer));
    let repairs = 0;
    let atBorder = 0;
    const compare = async (change: SeatChange, name: string) => {
      const before = baseline.sources.find(({ id }) => id === change.id);
      for (const bake of [sheetOnly, whole]) expect(bake.change(change), name).toBe(true);
      const touched = grounds.filter(({ unit }) => whole.needsRepair(unit) || whole.cameTo(unit).length);
      expect(touched.length, name).toBeGreaterThan(0);
      let laid = 0;
      for (const { unit, ground } of touched) {
        const [bySheet, byGround] = [copy(ground), copy(ground)];
        const rects = await whole.repair(unit, byGround);
        expect(await sheetOnly.repair(unit, bySheet), name).toBe(rects);
        expect(same(bySheet, byGround), `${name} on ${unit.key}`).toBe(true);
        laid += Number(rects > 0);
      }
      repairs += laid;
      atBorder += Number(laid > 1);
      // the same seat changing while its ground is laid, and changing back
      const boxes = [manifest.bounds[change.id], await whole.bounds(whole.sources.get(change.id))];
      for (const back of [false, true]) {
        if (back) for (const bake of [sheetOnly, whole]) bake.change({ id: change.id, off: !before || !!before.off, source: before });
        for (const box of boxes) {
          for (const { unit } of grounds) {
            const rect = box && seatOverlap(unit, box);
            if (!rect) continue;
            const expected = await whole.bare(unit, rect);
            await whole.shade(rect, expected);
            const patch = await sheetOnly.patch(change.id, rect);
            expect(patch && same(patch, expected), `${name}, laid${back ? ' back' : ''} on ${unit.key}`).toBe(true);
          }
        }
      }
      expect(units.some((unit) => sheetOnly.needsRepair(unit) || whole.needsRepair(unit)), name).toBe(false);
    };
    for (const id of Object.keys(at)) {
      const source = baseline.sources.find((source) => source.id === id);
      if (!source) continue;
      await compare({ id, off: !source.off }, source.off ? `${id} lit` : `${id} taken away`);
    }
    for (const { source } of finds) await compare({ id: source.id, off: false, source }, `${source.id} in sight`);
    for (const { source } of looks) await compare({ id: source.id, off: false, source }, `${source.id} as ${source.art}`);
    expect(Object.keys(at).filter((id) => /^sprite:stone:/.test(id))).not.toHaveLength(0);
    expect(looks.some(({ source }) => source.kind.includes('stump'))).toBe(true);
    expect(atBorder, 'seats that lie on two parts').toBeGreaterThan(0);

    // where two changed seats overlap the sheet steps back, and the picture is today's
    const slots = Object.keys(at).filter((id) => manifest.bounds[id]);
    const pair = slots.flatMap((a, i) => slots.slice(i + 1).filter((b) => meetsSeat(manifest.bounds[a]!, manifest.bounds[b]!)).map((b) => [a, b] as const))[0]!;
    expect(pair).toBeDefined();
    const both = new SeatBake(baseline, wholePictures);
    for (const id of pair) for (const bake of [both, whole]) bake.change({ id, off: true });
    expect(await both.patch(pair[0], manifest.bounds[pair[0]]!)).toBeUndefined();
    for (const { unit, ground } of grounds.filter(({ unit }) => whole.needsRepair(unit))) {
      const [bySheet, byGround] = [copy(ground), copy(ground)];
      await whole.repair(unit, byGround);
      await both.repair(unit, bySheet);
      expect(same(bySheet, byGround)).toBe(true);
    }
    const overlaps = slots.filter((a) => slots.some((b) => a !== b && meetsSeat(manifest.bounds[a]!, manifest.bounds[b]!)));
    const px = Object.values(at).reduce((sum, [, , w, h]) => sum + w * h, 0);
    const { width, height } = rendered.get(file)!;
    console.info('Bare ground sheet', { seats: Object.keys(at).length, looks: looks.length, px, memory: width * height * 4, repairs, atBorder, overlaps });
  } finally {
    vi.unstubAllGlobals();
  }
}, 240_000);

it.runIf(valleyAvailable)('lays all a fresh game sends from the small sheet alone, at each waking place', async () => {
  const { inputs: { raw }, units, pictures, rendered, manifest, fresh, finds, baseline } = await builtValley();
  stubImageData();
  try {
    const starts = Object.values(raw.pockets).flatMap(({ ground }) => ground?.length ? [ground.map(({ item }) => item)] : []);
    expect(starts.length).toBeGreaterThan(2);
    const whole = { plate: pictures.plate, read: async (file: string) => rendered.get(file) ?? pictures.read(file) };
    const shown = new Set<string>();
    for (const items of starts) {
      const own = Object.entries(raw.instances).flatMap(([id, inst]) => inst.kind === 'treasure' && items.includes(raw.treasures[inst.source]!.finds[0]!.item) ? [findSeatId(id)] : []);
      const lain = finds.filter(({ source }) => own.includes(source.id));
      expect(lain.map(({ source }) => source.kind), items.join()).not.toHaveLength(0);
      const asked: string[] = [];
      const bake = new SeatBake(baseline, {
        plate: async (unit) => { throw new Error(`a fresh game read the whole ground ${unit.key}`); },
        read: async (file) => { asked.push(file); return rendered.get(file)!; },
      });
      const ground = new SeatBake({ ...baseline, bare: undefined }, whole);
      for (const at of [bake, ground]) for (const { source, picture } of lain) at.art(source.art, picture as ImageData);
      for (const { source } of [...fresh, ...lain]) for (const at of [bake, ground]) at.change({ id: source.id, source, off: false });
      for (const unit of units) {
        expect(bake.needsRepair(unit), 'the ground waits for no repair').toBe(false);
        const built = rendered.get(manifest.files[unit.ground]!)!;
        const [laid, expected] = [0, 1].map(() => new ImageData(new Uint8ClampedArray(built.data), built.width, built.height)) as [ImageData, ImageData];
        for (const source of bake.cameTo(unit)) {
          const box = await bake.bounds(source);
          const rect = box && seatOverlap(unit, box);
          if (!rect) continue;
          const patch = await bake.patch(source.id, rect);
          expect(patch, `${source.id} on ${unit.key}`).toBeDefined();
          for (let y = 0; y < rect.h; y++) laid.data.set(patch!.data.subarray(y * rect.w * 4, (y + 1) * rect.w * 4), ((rect.y - unit.y + y) * laid.width + rect.x - unit.x) * 4);
          shown.add(source.id);
        }
        await ground.repair(unit, expected);
        expect(Buffer.from(laid.data.buffer).equals(Buffer.from(expected.data.buffer)), unit.key).toBe(true);
      }
      expect(asked).toEqual([manifest.bare!.file]);
    }
    expect([...shown].sort()).toEqual(finds.map(({ source }) => source.id).sort());
  } finally {
    vi.unstubAllGlobals();
  }
}, 240_000);

it('asks for every built picture by what is in it', async () => {
  const box = { x: 0, y: 0, w: 1, h: 1 };
  const source = { ...oak, picture: { ...box, file: 'seats/kit.png' } };
  const index = { files: { 'woods.png': 'seats/woods.png' }, bounds: {}, kit: { oak: { source }, bare: { source: oak } }, kitSheet: 'seats/kit.png', bare: { file: 'seats/bare.webp', at: {} } };
  const named = (bare: string) => seatRevisions(index, async (file) => Buffer.from(file === 'seats/bare.webp' ? bare : file));
  const [one, again, next] = [await named('a'), await named('a'), await named('b')];
  expect(one).toEqual(again);
  expect(one.bare!.file).toMatch(/^seats\/bare\.webp\?v=[\da-f]{10}$/);
  expect(next.bare!.file).not.toBe(one.bare!.file);
  expect({ ...next, bare: undefined }).toEqual({ ...one, bare: undefined });
  expect(one.files['woods.png']).toMatch(/^seats\/woods\.png\?v=/);
  expect(one.kitSheet).toMatch(/^seats\/kit\.png\?v=/);
  expect(one.kit!.oak!.source.picture!.file).toBe(one.kitSheet);
  expect(one.kit!.bare).toEqual({ source: oak });
});

it.runIf(valleyAvailable)('preserves every valley ground and colour sheet byte for byte', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'valley-seats-'));
  try {
    const written: string[] = [];
    const built = await valleySeatPictures(land, grass, async (file, expected) => {
      const path = join(folder, file);
      await writeSeatPixels(path, expected);
      const actual = await readSeatPixels(path);
      expect(actual.width).toBe(expected.width);
      expect(actual.height).toBe(expected.height);
      expect(Buffer.from(actual.data).equals(Buffer.from(expected.data))).toBe(true);
      written.push(file);
    });
    expect(Object.keys(built.kit ?? {})).not.toHaveLength(0);
    expect(Object.keys(built.files).sort()).toEqual([
      'tiles/ground-0-0.webp', 'tiles/ground-0-1.webp', 'tiles/ground-1-0.webp', 'tiles/ground-1-1.webp',
      'tiles/objects-0-0.webp', 'tiles/objects-0-1.webp', 'tiles/objects-1-0.webp', 'tiles/objects-1-1.webp',
      'tiles/w-0-0-tall-c.webp', 'tiles/w-0-1-tall-c.webp', 'tiles/w-1-0-tall-c.webp', 'tiles/w-1-1-tall-c.webp',
      'woods.png',
    ]);
    expect(written.sort()).toEqual([...Object.values(built.files), built.kitSheet, built.bare?.file].sort());
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}, 120_000);
