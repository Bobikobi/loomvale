import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readSeatPixels, valleySeatPictures, writeSeatPixels } from '../../tools/src/seat-build';
import { describe, expect, it, vi } from 'vitest';
import { SeatBake, type SeatSource, type SeatUnit } from '../src/painted-seat-bake';

const unit: SeatUnit = { key: 'ground', ground: 'bare', x: 0, y: 0, w: 80, h: 60 };
const oak: SeatSource = { id: 'oak', kind: 'oak', rest: 'rooted', art: 'oak', sx: 0, sy: 0, x: 22, y: 20, w: 8, h: 12, movable: true };
const pixels = (w: number, h: number): ImageData => new ImageData(new Uint8ClampedArray(w * h * 4).fill(180), w, h);

describe('built seats', () => {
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
    vi.stubGlobal('ImageData', class {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;
      constructor(data: Uint8ClampedArray | number, width: number, height?: number) {
        this.width = typeof data === 'number' ? data : width;
        this.height = height ?? width;
        this.data = typeof data === 'number' ? new Uint8ClampedArray(data * width * 4) : data;
      }
    });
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

it.runIf(valleyAvailable)('preserves every valley ground and colour sheet byte for byte', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'valley-seats-'));
  try {
    const built = await valleySeatPictures(land, grass, (file, picture) => writeSeatPixels(join(folder, file), picture));
    expect(Object.keys(built.files).sort()).toEqual([
      'tiles/ground-0-0.webp', 'tiles/ground-0-1.webp', 'tiles/ground-1-0.webp', 'tiles/ground-1-1.webp',
      'tiles/objects-0-0.webp', 'tiles/objects-0-1.webp', 'tiles/objects-1-0.webp', 'tiles/objects-1-1.webp',
      'tiles/w-0-0-tall-c.webp', 'tiles/w-0-1-tall-c.webp', 'tiles/w-1-0-tall-c.webp', 'tiles/w-1-1-tall-c.webp',
      'woods.png',
    ]);
    await valleySeatPictures(land, grass, async (file, expected) => {
      const actual = await readSeatPixels(join(folder, file));
      expect(actual.width).toBe(expected.width);
      expect(actual.height).toBe(expected.height);
      expect(Buffer.from(actual.data).equals(Buffer.from(expected.data))).toBe(true);
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}, 120_000);
