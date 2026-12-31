/** A strike comes into a house by its window (room-strike.ts): the panes light most, then the patch under them, then the wall farthest off, on the houses' own pictures; at rest nothing of it is drawn, and the light seen is of the strike whose thunder is heard. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as Phaser from 'phaser';
import { describe, expect, test } from 'vitest';
import { readPng } from '../../tools/src/pngcache';
import { STRIKE_DISTANCE, THUNDER_CHARGE } from '../src/audio/nature-schedule';
import { HouseRoom, type RoomSheet, houseLights, windowAt } from '../src/house-room';
import { LightningClock, flashAt, lightningStrokes } from '../src/lightning';
import { HOUSES } from '../src/room-house';
import { shadeUnder } from '../src/room-shade';
import { STRIKE_FULL, STRIKE_TEXEL, StrikeWatch, laidOver, strikeGain, strikeOf } from '../src/room-strike';
import type { WindowLook } from '../src/room-window';

const dir = join(__dirname, '..', 'painted', 'rooms');
const mean = (v: readonly number[]): number => (v[0]! + v[1]! + v[2]!) / 3;

describe.each(Object.values(HOUSES).map((h) => [h.sheet, h] as const))('a strike in %s', (sheet, house) => {
  const d = JSON.parse(readFileSync(join(dir, `${sheet}.json`), 'utf8')) as RoomSheet;
  const png = readPng(join(dir, `${sheet}.png`));
  const lights = houseLights(d, house);
  const from = windowAt(d);
  const colour = (x: number, y: number): number[] => [0, 1, 2].map((c) => png.data[(y * png.width + x) * 4 + c]! / 255);
  /** the house on a scene that draws nothing and keeps what each picture was told */
  const build = () => {
    const made: { frame: string; visible: boolean; alpha: number; tint: number }[] = [];
    const image = (_x: number, _y: number, _k: string, frame: string) => {
      const it = { frame, visible: true, alpha: 1, tint: 0xffffff };
      made.push(it);
      const self: Record<string, unknown> = Object.assign(it, {
        setOrigin: () => self, setScale: () => self, setRotation: () => self, setFrame: () => self, setDepth: () => self, setBlendMode: () => self, setPosition: () => self,
        setTint: (v: number) => { it.tint = v; return self; }, setAlpha: (v: number) => { it.alpha = v; return self; }, setVisible: (v: boolean) => { it.visible = v; return self; },
      });
      return self;
    };
    const room = new HouseRoom({ textures: { get: () => ({ has: () => true }), exists: () => false, createCanvas: (_k: string, w: number, h: number) => ({ getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(4 * w * h) }), putImageData() { /* kept nowhere */ } }), refresh() { /* no card */ } }) }, add: { image } } as unknown as Phaser.Scene, d, 1);
    const of = (frame: string) => made.find((m) => m.frame === frame)!;
    return { room, made, of };
  };
  const look = (sun: number, veil: number): WindowLook => ({ glass: 0x8090a0, veil, veilTint: 0x405060, drops: 8, dropTint: 0, mist: 0, mistTint: 0, sun });

  const rgb = (tint: number): number[] => [16, 8, 0].map((n) => ((tint >> n) & 255) / 255);
  /** the mean of a place of the room's picture (art px, a box), as the night's shade and a stroke leave it; `pane`: the glass itself, under the same two */
  const channels = (box: readonly number[], night: number, lift: number, pane = false, sun = 0): number[] => {
    const s = strikeOf(lift, night);
    const { room, of } = build();
    room.window(look(sun, 0));
    room.strike(s);
    const [veil, lit] = [of('veil'), of('day')];
    const [sky, cold] = [rgb(veil.tint), rgb(lit.tint)];
    const sum = [0, 0, 0];
    let n = 0;
    for (let y = box[1]!; y < box[1]! + box[3]!; y++) {
      for (let x = box[0]!; x < box[0]! + box[2]!; x++) {
        const [ux, uy] = [(x - d.inside[0]) / d.px, (y - d.inside[1]) / d.px];
        const shade = shadeUnder(lights, ux, uy).map((v) => 1 + (v - 1) * night);
        const gain = strikeGain(from, night > 0.5 ? lights : undefined, ux, uy);
        const [dx, dy] = [x - d.daylight.at[0], y - d.daylight.at[1]];
        const day = dx >= 0 && dy >= 0 && dx < d.daylight.frame[2] && dy < d.daylight.frame[3] ? colour(d.daylight.frame[0] + dx, d.daylight.frame[1] + dy) : [0, 0, 0];
        const own = colour(d.room[0] + x, d.room[1] + y);
        const at = own.map((v, c) => (pane ? 0.35 * (1 - veil.alpha) + sky[c]! * veil.alpha : v + day[c]! * cold[c]! * lit.alpha));
        at.forEach((v, c) => { sum[c]! += Math.min(1, v * shade[c]! * (1 + gain[c]! * s.room)); });
        n++;
      }
    }
    return sum.map((v) => v / n);
  };
  const seen = (...a: Parameters<typeof channels>): number => mean(channels(...a));
  const [wx, wy] = d.window.at;
  const [px, py, pw, ph] = d.window.panes[0]!;
  const panes = [wx + px, wy + py, pw, ph];
  /** the brightest square of the sun's own picture on the floor */
  const patch = (() => {
    let best = [0, 0, 16, 16];
    let most = -1;
    const [fx, fy, fw, fh] = d.daylight.frame;
    for (let y = Math.max(0, 200 - d.daylight.at[1]); y + 16 <= fh; y += 4) {
      for (let x = 0; x + 16 <= fw; x += 4) {
        const v = mean(colour(fx + x + 8, fy + y + 8));
        if (v > most) [most, best] = [v, [d.daylight.at[0] + x, d.daylight.at[1] + y, 16, 16]];
      }
    }
    return best;
  })();
  const far = [from.x < (d.size[0] / d.px) / 2 ? d.size[0] - 60 : 30, 100, 24, 24];

  test.each([['the nearest', 1], ['a far one', 0.2]] as const)('%s, by night and by day: the panes rise most, then the patch, then the far wall, which still answers', (_name, share) => {
    for (const night of [1, 0]) {
      const lift = share * STRIKE_FULL;
      const rise = (box: readonly number[], pane = false): number => seen(box, night, lift, pane) - seen(box, night, 0, pane);
      const [p, f, w] = [rise(panes, true), rise(patch), rise(far)];
      expect(p).toBeGreaterThan(f * 1.5);
      expect(f).toBeGreaterThan(w * 1.5);
      expect(w).toBeGreaterThan(0);
    }
  });

  test("the picture's coarse texels, drawn smooth, stay by the light worked out at every unit", () => {
    const at = (i: number, j: number) => strikeGain(from, lights, (i + 0.5) * STRIKE_TEXEL, (j + 0.5) * STRIKE_TEXEL);
    let worst = 0;
    let sum = 0;
    let n = 0;
    for (let y = 4; y < 88; y++) {
      for (let x = 4; x < 116; x++) {
        const [u, v] = [(x + 0.5) / STRIKE_TEXEL - 0.5, (y + 0.5) / STRIKE_TEXEL - 0.5];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const [a, b, c, e] = [at(i, j)[1], at(i + 1, j)[1], at(i, j + 1)[1], at(i + 1, j + 1)[1]];
        const smooth = (a * (1 - u + i) + b * (u - i)) * (1 - v + j) + (c * (1 - u + i) + e * (u - i)) * (v - j);
        const off = Math.abs(smooth - strikeGain(from, lights, x + 0.5, y + 0.5)[1]);
        worst = Math.max(worst, off);
        sum += off;
        n++;
      }
    }
    expect(sum / n).toBeLessThan(0.01);
    expect(worst).toBeLessThan(0.12);
  });

  test('a thunder is known for a near one from 700 metres and less, at 60 frames a second and at 30, and not from 1000', () => {
    const near = (distanceMetres: number, leadMs: number, frame: number, seed: number) => {
      const strike = { atMs: 0, soundAtMs: leadMs + distanceMetres / 0.343, distanceMetres, leadMs, seed } as unknown as Parameters<typeof flashAt>[0];
      const watch = new StrikeWatch();
      let t = 7;
      for (; t < strike.soundAtMs; t += frame) watch.see(flashAt(strike, t, true), t);
      return watch.near(t);
    };
    for (const frame of [16, 33]) {
      for (let seed = 1; seed < 40; seed++) {
        expect(near(140, 1300, frame, seed)).toBe(true);
        expect(near(400, 0, frame, seed)).toBe(true);
        expect(near(700, 0, frame, seed)).toBe(true);
        expect(near(1000, 0, frame, seed)).toBe(false);
        expect(near(2500, 0, frame, seed)).toBe(false);
      }
    }
  });

  test('the wood round the panes turns cold and not to sunlit gold: blue rises at least as much as red, by night and by day, and it stays under the panes', () => {
    const [, , gw, gh] = d.window.glass;
    const wood = { left: [wx - 8, wy, 6, gh], right: [wx + gw + 2, wy, 6, gh], sill: [wx - 4, wy + gh + 1, gw + 8, 4] };
    for (const night of [0, 1]) {
      const sky = mean(channels(panes, night, STRIKE_FULL, true));
      for (const [name, box] of Object.entries(wood)) {
        const [calm, lit] = [channels(box, night, 0), channels(box, night, STRIKE_FULL)];
        expect(lit[2]! - calm[2]!, `${name} at night ${night}`).toBeGreaterThanOrEqual(lit[0]! - calm[0]!);
        expect(mean(lit), name).toBeLessThan(sky);
      }
    }
  });

  test('by day no flame shapes the answer: two places as far from the window rise alike', () => {
    const near = strikeGain(from, undefined, from.x - 10, from.y + 20);
    expect(near).toEqual(strikeGain(from, undefined, from.x + 10, from.y + 20));
  });

  test('a stroke over a sunlit patch turns it cold by its own share, with no step from no sun to a little', () => {
    const { room, of } = build();
    room.window(look(0, 0));
    room.strike({ pane: 1, patch: 0.5 });
    const none = rgb(of('day').tint);
    room.window(look(0.01, 0));
    rgb(of('day').tint).forEach((v, c) => expect(Math.abs(v - none[c]!)).toBeLessThan(0.02));
    room.strike({ pane: 1, patch: 1 });
    expect(rgb(of('day').tint)[0]).toBeLessThan(0.7);
  });

  test('the far wall keeps its colours: it is brightened by less than a third, and black stays black', () => {
    const x = (far[0]! - d.inside[0]) / d.px;
    for (const g of strikeGain(from, lights, x, 25)) expect(g).toBeLessThan(1 / 3);
  });

  test('uses the pictures the room has, and leaves them as they were when the stroke is over', () => {
    const { room, made, of } = build();
    for (const [sun, veil] of [[0, 0], [0, 0.5], [0.4, 0]] as const) {
      room.window(look(sun, veil));
      const before = made.map((m) => ({ ...m }));
      room.strike({ pane: 1, patch: 1 });
      expect([of('veil').visible, of('veil').alpha, of('day').visible, of('day').alpha]).toEqual([true, 1, true, 1]);
      room.strike({ pane: 0, patch: 0 });
      expect(made.map(({ visible, alpha, tint, frame }) => [frame, visible, visible && alpha, visible && tint])).toEqual(before.map(({ visible, alpha, tint, frame }) => [frame, visible, visible && alpha, visible && tint]));
      expect(of('day').visible).toBe(sun > 0);
      expect(of('veil').visible).toBe(veil > 0);
    }
  });
});

describe('a stroke in a room', () => {
  test('is nothing at rest, never more than whole, and stronger by night', () => {
    expect(strikeOf(0, 1)).toEqual({ pane: 0, patch: 0, room: 0 });
    expect(strikeOf(9, 1)).toEqual({ pane: 1, patch: 1, room: 1 });
    expect(strikeOf(STRIKE_FULL, 0).room).toBeLessThan(1);
  });

  test('one colour over another: none of it leaves the first, all of it is the second, half lies between', () => {
    expect(laidOver(0x405060, 0.5, [1, 1, 1], 0)).toEqual({ tint: 0x405060, alpha: 0.5 });
    expect(laidOver(0x405060, 0.5, [1, 1, 1], 1)).toEqual({ tint: 0xffffff, alpha: 1 });
    expect(laidOver(0, 1, [1, 1, 1], 0.5)).toEqual({ tint: 0x808080, alpha: 1 });
  });

  test('comes from the strike whose thunder is heard: the window is lit at its strokes alone, by its distance, and its thunder comes at its own time', () => {
    const clock = new LightningClock();
    let struck: Parameters<typeof flashAt>[0] | undefined;
    let start = 0;
    let lit = 0;
    for (let t = 0; t < 200_000 && clock.rolls === 0; t += 10) {
      const now = clock.update(1318, t, THUNDER_CHARGE, t, true, false);
      if (now.struck) {
        struck = now.struck;
        start = t;
      }
      const s = strikeOf(now.lift, 1);
      if (!struck) expect(s.pane).toBe(0);
      else {
        expect(s).toEqual(strikeOf(flashAt(struck, struck.atMs + t - start, true, false, lightningStrokes(struck)), 1));
        if (s.pane > 0) lit++;
      }
      if (clock.rolls > 0) expect(Math.abs(t - start - (struck!.soundAtMs - struck!.atMs))).toBeLessThanOrEqual(10);
    }
    expect(clock.rolls).toBe(1);
    expect(lit).toBeGreaterThan(0);
    expect(struck!.distanceMetres).toBeGreaterThanOrEqual(STRIKE_DISTANCE[0]);
  });
});
