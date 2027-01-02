/** The mist on a warm room's window (game/src/room-mist.ts): where it lies, and what of the air brings it and takes it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as Phaser from 'phaser';
import { beforeAll, describe, expect, test } from 'vitest';
import * as kernel from '@game/kernel';
import type { WeatherName } from '@game/schema';

import { loadBundle } from '../../tools/test/helpers/world';
import { airCard, coldOf, frontsOf, sunOf, warmOf } from '../src/air';
import { DayAir } from '../src/day-air';
import { HouseRoom, type RoomSheet } from '../src/house-room';
import { lightRowsOf } from '../src/painted-table';
import { mistAt } from '../src/room-mist';
import type { WindowLook } from '../src/room-window';

const sheet = (id: string) => JSON.parse(readFileSync(join(__dirname, '..', 'painted', 'rooms', `${id}.json`), 'utf8')) as RoomSheet;
const { panes, mist } = sheet('maru-house').window;
const [WINTER, SPRING, SUMMER, AUTUMN] = [0, 1, 2, 3];

describe('where it lies', () => {
  test('in the lower corners of each pane and along its sill; the middle and the upper half are clear', () => {
    panes.forEach(([, py, w, h], n) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const a = mistAt(panes, mist!, n, x, y);
        expect(a).toBeLessThanOrEqual(1);
        if (y < h / 2 - 2 || (Math.abs(x - (w - 1) / 2) < 2 && y < h - 5)) expect(a, `pane ${n} ${x},${y}`).toBeLessThan(0.15);
      }
      // the upper panes stand on the window's bar: their lowest row is its rim
      const sill = mistAt(panes, { runs: [] }, n, 1, h - 1);
      if (py === 0) {
        expect(sill).toBe(0);
        expect(mistAt(panes, { runs: [] }, n, 1, h - 2)).toBeGreaterThan(0.9);
      } else expect(sill).toBe(1);
    });
  });

  test('no two panes have the same mist, and a run of a drop is clear', () => {
    const drawn = (n: number) => Array.from({ length: 13 * 14 }, (_, i) => mistAt(panes, mist!, n, i % 14, Math.floor(i / 14)).toFixed(2)).join();
    expect(new Set(panes.map((_, n) => drawn(n))).size).toBe(panes.length);
    for (const [n, x, row] of mist!.runs) expect(mistAt(panes, mist!, n, x, row - 2)).toBeLessThan(0.1);
  });
});

describe('what brings it', () => {
  let b: kernel.Bundle;
  beforeAll(() => {
    b = loadBundle();
  });
  const rows = lightRowsOf({ id: '' });
  const card = () => airCard(b.map.cards!.find((c) => c.id === b.map.card)!);
  const under = (word: WeatherName, tick: number) => ({ pos: [0, 0], tick, sky: () => word, state: {} });
  /** the fronts of a rain day, as the valley's air plans them */
  const rainsOf = (n: number) => frontsOf({ word: 'rain', draw: kernel.worldSky(b, {}, 0, 0, n).draw }, kernel.worldSky(b, {}, 0, 0, n - 1), card(), b.params.day_length_ms);
  /** a day starts at noon */
  const minuteAt = (at: number) => ((at / b.params.day_length_ms) * 1440 + 720) % 1440;

  test('the cold: whole on a wet winter night, some in spring and autumn, little at a winter noon, none in summer', () => {
    const at = (season: number, sun: number, light: number) => coldOf(warmOf(card(), sun, light, 0.65), season);
    expect(at(WINTER, 0, 1)).toBe(1);
    expect(at(WINTER, 1, 0.2)).toBeLessThan(0.35);
    for (const s of [SPRING, AUTUMN]) {
      expect(at(s, 0, 1)).toBeGreaterThan(0.4);
      expect(at(s, 0, 1)).toBeLessThan(1);
    }
    expect(at(SUMMER, 0, 1)).toBe(0);
  });

  test('a day of rain gathers it and lets it go with no step, it is gone an hour after the rain, and a dry night has none', () => {
    const air = new DayAir(b);
    const D = b.params.day_length_ms;
    const hour = D / 24;
    let most = 0;
    for (let n = 0; n < 40; n++) {
      const spells = rainsOf(n);
      let was = 0;
      for (let at = 0; at < D; at += 1000) {
        const s = under('rain', n * D + at);
        air.read(s);
        const a = air.misted(s, sunOf(rows, minuteAt(at)), WINTER, false);
        expect(Math.abs(a - was)).toBeLessThan(0.05);
        was = a;
        most = Math.max(most, a);
        if (spells.every((x) => at <= x.first || at >= x.first + x.onset + x.body + hour)) expect(a, `day ${n} at ${at}`).toBe(0);
        if (at % 100_000 === 0) {
          // another room's air reads the same window at the same moment: nothing is kept
          const other = new DayAir(b);
          other.read(s);
          expect(other.misted(s, sunOf(rows, minuteAt(at)), WINTER, false)).toBe(a);
        }
      }
    }
    expect(most).toBeGreaterThan(0.9);
    const dry = under('clear', D / 2);
    air.read(dry);
    expect(air.misted(dry, 0, WINTER, false)).toBe(0);
  });

  test('a rain that ends on a spring night leaves its mist for most of an hour, as a winter one does', () => {
    const air = new DayAir(b);
    const D = b.params.day_length_ms;
    const hour = D / 24;
    let seen = 0;
    for (let n = 0; n < 200 && seen < 5; n++) {
      const spells = rainsOf(n);
      const end = (x: (typeof spells)[number]) => x.first + x.onset + x.body;
      // a strong one that ends in the dark, with none after it for two hours
      const it = spells.find((x) => x.peak >= 900 && x.body > 2 * hour && sunOf(rows, minuteAt(end(x))) === 0 && spells.every((y) => y.first <= x.first || y.first > end(x) + 2 * hour));
      if (!it) continue;
      seen++;
      const share = (after: number) => {
        const s = under('rain', n * D + end(it) + after);
        air.read(s);
        return air.misted(s, 0, SPRING, false);
      };
      const during = share(-hour);
      expect(share(-hour / 4), `day ${n}`).toBeGreaterThan(during * 0.45);
      expect(share(hour)).toBe(0);
    }
    expect(seen).toBeGreaterThan(0);
  });

  test('a rain that is held for a still has it whole', () => {
    const air = new DayAir(b);
    const s = under('clear', 0);
    air.read(s, 'rain');
    expect(air.misted(s, 0, WINTER, true)).toBe(1);
  });
});

describe('in the room', () => {
  const build = (id: string) => {
    const made: { key: string; visible: boolean; alpha: number; tint: number; depth: number }[] = [];
    let canvases = 0;
    const image = (_x: number, _y: number, sheetKey: string, frame?: string) => {
      const it = { key: frame ?? sheetKey, visible: true, alpha: 1, tint: 0xffffff, depth: 0 };
      made.push(it);
      const self: Record<string, unknown> = Object.assign(it, {
        setOrigin: () => self, setScale: () => self, setRotation: () => self, setFrame: () => self, setBlendMode: () => self, setPosition: () => self,
        setDepth: (v: number) => { it.depth = v; return self; }, setTint: (v: number) => { it.tint = v; return self; }, setAlpha: (v: number) => { it.alpha = v; return self; }, setVisible: (v: boolean) => { it.visible = v; return self; },
      });
      return self;
    };
    const createCanvas = (_k: string, w: number, h: number) => {
      canvases++;
      return { getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(4 * w * h) }), putImageData() { /* kept nowhere */ } }), refresh() { /* no card */ } };
    };
    const room = new HouseRoom({ textures: { get: () => ({ has: () => true }), exists: () => false, createCanvas }, add: { image } } as unknown as Phaser.Scene, sheet(id), 1);
    return { room, canvases: () => canvases, of: (key: string) => made.find((m) => m.key === key) };
  };
  const look = (share: number): WindowLook => ({ glass: 0x8090a0, veil: 0, veilTint: 0x405060, drops: 8, dropTint: 0, mist: share, mistTint: 0x808088, sun: 0 });

  test('it is not drawn without a cold rain, lies between the glass and the drops, and one picture serves every strength', () => {
    const { room, of, canvases } = build('maru-house');
    const it = of('room-mist:maru-house')!;
    expect(it.visible).toBe(false);
    for (const share of [0.02, 0.5, 1]) {
      room.window(look(share));
      expect([it.visible, it.alpha]).toEqual([true, share]);
    }
    expect(it.depth).toBeGreaterThan(of('glass')!.depth);
    expect(it.depth).toBeLessThan(of('drop')!.depth);
    room.window(look(0));
    expect(it.visible).toBe(false);
    expect(canvases()).toBe(1);
  });

  test('a stroke outside lights it, and it has its own grey again after', () => {
    const { room, of } = build('maru-house');
    const it = of('room-mist:maru-house')!;
    room.window(look(1));
    const calm = it.tint;
    room.strike({ pane: 1, patch: 0 });
    expect(it.tint & 255).toBeGreaterThan(calm & 255);
    room.strike({ pane: 0, patch: 0 });
    expect(it.tint).toBe(calm);
  });

  test('only a window whose sheet says so has it', () => {
    expect(build('pell-shop').of('room-mist:pell-shop')).toBeUndefined();
  });
});
