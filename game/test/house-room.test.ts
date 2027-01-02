import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as Phaser from 'phaser';
import { describe, expect, test } from 'vitest';

import { readPng } from '../../tools/src/pngcache';
import { HouseRoom, type RoomSheet, breathTo, emberAt, emberTint, houseGlows, houseLights, nextFlame, pictureBox, sparkAt } from '../src/house-room';
import { CandleFlame, candleWaxLoss } from '../src/room-flames';
import { CELL, HOUSES, houseBlocked, houseStairsTop } from '../src/room-house';
import { SHADE_DEPTH, SHADE_FAR, glowUnder, shadeUnder } from '../src/room-shade';
import { MOTES, type WindowLook } from '../src/room-window';

const dir = join(__dirname, '..', 'painted', 'rooms');
/** The rows a house has at least, by its sheet: every thing in it is an object of its own. */
const LEAST: Readonly<Record<string, number>> = { 'maru-house': 81, 'pell-shop': 40 };
/** What the walk map calls a piece, by its row in the house's sheet; the chimney is part of the wall and has no row. */
const ROW: Readonly<Record<string, string>> = {
  map: 'maru_map', bed: 'house_bed', desk: 'maru_desk', bucket: 'water_bucket', 'coat pegs': 'peg_rail', stairs: 'stair_rail', post: 'house_post', 'low wall, up the room': 'low_wall_side',
  'low wall, along the front': 'low_wall_front', jar: 'tall_jar', sack: 'grain_sack', hearth: 'stone_hearth', mat: 'woven_floor_mat', 'broom and jug': 'broom',
  shelf: 'goods_shelf',
};

describe.each(Object.entries(HOUSES))('the painted house of %s', (_id, house) => {
  const d = JSON.parse(readFileSync(join(dir, `${house.sheet}.json`), 'utf8')) as RoomSheet;
  const png = readFileSync(join(dir, `${house.sheet}.png`));
  const wide = png.readUInt32BE(16);
  const high = png.readUInt32BE(20);
  const inside = ([x, y, w, h]: readonly number[], [bx, by, bw, bh]: readonly number[]) => x! >= bx! && y! >= by! && x! + w! <= bx! + bw! && y! + h! <= by! + bh!;

  test('one sheet of at most 1024 x 1024 holds every frame', () => {
    expect(existsSync(join(dir, `${house.sheet}.png`))).toBe(true);
    expect(Math.max(wide, high)).toBeLessThanOrEqual(1024);
    const frames = [d.room, d.daylight.frame, d.window.glass, d.window.veil, d.window.drop, ...(d.lantern ? [d.lantern.lit] : []), ...(d.shaft ? [d.shaft.frame, d.shaft.mote] : []), ...d.fire.frames, ...(d.fire.spark ? [d.fire.spark.frame] : []), ...(d.fire.embers ?? []).map((e) => e.frame), ...d.candles.flatMap((c) => (c.wax ? [c.frame, c.wax] : [c.frame])), ...d.stand.map((s) => s.frame), ...d.objects.map((o) => o.frame)];
    for (const f of frames) expect(inside(f, [0, 0, wide, high])).toBe(true);
  });

  test('every object is a row with an id of its own, a name, a foot, fixed or not, its frame and its source; what stands on another lies in that one\'s frame', () => {
    expect(d.objects.length).toBeGreaterThanOrEqual(LEAST[house.sheet]!);
    expect(new Set(d.objects.map((o) => o.id)).size).toBe(d.objects.length);
    const stand = new Map(d.stand.map((s) => [s.id, s.frame]));
    for (const o of d.objects) {
      expect(o.name.length).toBeGreaterThan(2);
      expect(o.foot).toHaveLength(2);
      expect(typeof o.fixed).toBe('boolean');
      expect(Object.keys(d.sources)).toContain(o.from);
      if (o.on) expect(d.objects.some((h) => h.id === o.on)).toBe(true);
      expect(inside(o.frame, stand.get(o.id) ?? stand.get(o.on ?? '') ?? d.room), o.id).toBe(true);
    }
  });

  test('the walk map and the rows agree on what is fixed, and every piece of the map has its row', () => {
    const rows = new Map(d.objects.map((o) => [o.id, o]));
    for (const p of house.pieces) {
      if (p.name === 'chimney') continue;
      const row = rows.get(p.name === 'window' ? d.window.on : (ROW[p.name] ?? p.name.replaceAll(' ', '_')));
      expect(row, p.name).toBeDefined();
      expect(row!.fixed, p.name).toBe(p.fixed === true);
    }
  });

  test('the walk map lies inside the picture, and coming up the stairs the player stands on free floor beside them', () => {
    const box = pictureBox(d);
    expect(box.x + box.w).toBeGreaterThan(house.cols * CELL);
    expect(box.y + box.h).toBeGreaterThan(house.rows * CELL);
    const top = houseStairsTop(house);
    expect(top !== undefined).toBe(house.pieces.some((p) => p.act === 'stairs'));
    if (top) expect(houseBlocked(house).has(`${top[0]},${top[1]}`)).toBe(false);
  });

  test('at night the light comes from the fire: the floor before it is lit, the floor across the room from it is dark and not black', () => {
    const lights = houseLights(d, house);
    const [fire] = lights;
    const near = shadeUnder(lights, fire!.x - 12, fire!.y + 12)[0];
    // over the stairs' head, which keeps a little light of its own
    const far = shadeUnder(lights, house.hearth === 'left' ? house.cols * CELL - 4 : 4, 48)[0];
    expect(near).toBeGreaterThan(0.9);
    expect(far).toBeLessThan(0.3);
    expect(far).toBeGreaterThanOrEqual(SHADE_FAR[0]);
  });

  test('at night the way out is found: the floor inside the door, and the head of the stairs, keep half as much again as a dark corner', () => {
    const lights = houseLights(d, house);
    const [floor] = shadeUnder(lights, (house.door + 0.5) * CELL, house.rows * CELL - 4);
    expect(floor).toBeGreaterThan(1.5 * SHADE_FAR[0]);
    const stairs = house.pieces.find((p) => p.act === 'stairs')?.box;
    if (stairs) expect(shadeUnder(lights, stairs[0] + stairs[2] / 2, stairs[1] + stairs[3] * 0.7)[0]).toBeGreaterThan(1.5 * SHADE_FAR[0]);
  });

  test('every flame has a glow of its own, and a flame far from it adds nothing there', () => {
    const glows = houseGlows(d);
    expect(glows.length).toBeGreaterThanOrEqual(1 + (d.lantern ? 1 : 0) + d.candles.length);
    const [fire] = houseLights(d, house);
    const [r, g, b] = glowUnder(glows, fire!.x, fire!.y);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r).toBeLessThan(0.45);
    expect(glowUnder(glows, house.hearth === 'left' ? house.cols * CELL - 4 : 4, 84)[0]).toBeLessThan(0.02);
  });
});

describe.each(Object.values(HOUSES).map((h) => h.sheet))('the fire of %s', (sheet) => {
  const d = JSON.parse(readFileSync(join(dir, `${sheet}.json`), 'utf8')) as RoomSheet;

  test("its glow follows the flame: each frame's breath is that flame's own size, as drawn", () => {
    const png = readPng(join(dir, `${sheet}.png`));
    const size = d.fire.frames.map(([x, y, w, h]) => {
      let sum = 0;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const p = (j * png.width + i) * 4; sum += Math.max(png.data[p]!, png.data[p + 1]!, png.data[p + 2]!) * png.data[p + 3]!; }
      return sum;
    });
    const [low, high] = [Math.min(...size), Math.max(...size)];
    expect(d.fire.breath).toHaveLength(size.length);
    size.forEach((v, i) => expect(d.fire.breath[i]).toBeCloseTo((v - low) / (high - low), 1));
  });

  /** The frames shown over so many steps, from the first. */
  const burnt = (steps: number): number[] => {
    const out = [0];
    let was = 0;
    for (let n = 1; n < steps; n++) {
      const now = out[n - 1]!;
      out.push(nextFlame(d.fire.next[now]!, was, n));
      was = now;
    }
    return out;
  };

  test('two frames that follow each other are near in size and shape, and nearer than the farthest two', () => {
    const png = readPng(join(dir, `${sheet}.png`));
    const apart = ([ax, ay, w, h]: readonly number[], [bx, by]: readonly number[]) => {
      let sum = 0;
      for (let j = 0; j < h!; j++) for (let i = 0; i < w!; i++) {
        const [p, q] = [((ay! + j) * png.width + ax! + i) * 4, ((by! + j) * png.width + bx! + i) * 4];
        for (let c = 0; c < 3; c++) sum += Math.abs(png.data[p + c]! * png.data[p + 3]! - png.data[q + c]! * png.data[q + 3]!);
      }
      return sum;
    };
    const f = d.fire.frames;
    const far = Math.max(...f.flatMap((a) => f.map((b) => apart(a, b))));
    expect(d.fire.next).toHaveLength(f.length);
    d.fire.next.forEach((list, i) => {
      expect(list.length).toBeGreaterThan(1);
      expect(list).not.toContain(i);
      for (const j of list) {
        expect(apart(f[i]!, f[j]!)).toBeLessThan(0.75 * far);
        expect(Math.abs(d.fire.breath[i]! - d.fire.breath[j]!)).toBeLessThanOrEqual(0.5);
      }
    });
  });

  test('no round is seen: every frame comes, and what follows one is not the same each time', () => {
    const run = burnt(800);
    expect(new Set(run).size).toBe(d.fire.frames.length);
    for (let n = 2; n < run.length; n++) expect(run[n] === run[n - 2] && d.fire.next[run[n - 1]!]!.length > 1).toBe(false);
    for (let round = 2; round <= 40; round++) {
      let same = 0;
      for (let n = round; n < run.length; n++) if (run[n] === run[n - round]) same++;
      expect(same / (run.length - round)).toBeLessThan(0.5);
    }
  });

  test('its glow opens and closes with the flames that come, and never jumps', () => {
    let glow = d.fire.breath[0]!;
    const lit = burnt(400).map((f) => {
      const was = glow;
      glow = breathTo(glow, d.fire.breath[f]!);
      expect(Math.abs(glow - was)).toBeLessThanOrEqual(0.5);
      return glow;
    });
    expect(Math.max(...lit) - Math.min(...lit)).toBeGreaterThan(0.5);
  });
});

describe('the embers of an open hearth', () => {
  const sheet = (name: string) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as RoomSheet;
  const d = sheet('maru-house');

  test('are the hearth\'s own drawn pixels, each in its place; the closed stove has none', () => {
    expect(sheet('pell-shop').fire.embers).toBeUndefined();
    const png = readPng(join(dir, 'maru-house.png'));
    const hearth = d.stand.find((s) => s.id === d.fire.on)!;
    let glowing = 0;
    for (const { at, frame: [x, y, w, h] } of d.fire.embers!) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = ((y + j) * png.width + x + i) * 4;
      if (!png.data[p + 3]) continue;
      glowing++;
      const q = ((hearth.frame[1] + at[1] - hearth.at[1] + j) * png.width + hearth.frame[0] + at[0] - hearth.at[0] + i) * 4;
      expect([...png.data.subarray(p, p + 4)]).toEqual([...png.data.subarray(q, q + 4)]);
    }
    expect(glowing).toBeGreaterThan(80);
  });

  test('swell and sink slowly, each at its own pace: no two go together, and none moves by more than a little in a step', () => {
    const n = d.fire.embers!.length;
    const run = Array.from({ length: n }, (_, i) => Array.from({ length: 1600 }, (__, k) => emberAt(i, k * 75)));
    for (const heat of run) {
      expect(Math.max(...heat) - Math.min(...heat)).toBeGreaterThan(0.6);
      for (let k = 1; k < heat.length; k++) expect(Math.abs(heat[k]! - heat[k - 1]!)).toBeLessThan(0.06);
    }
    const alike = (a: number[], b: number[]) => {
      const mean = (v: number[]) => v.reduce((t, x) => t + x, 0) / v.length;
      const [ma, mb] = [mean(a), mean(b)];
      const sum = (f: (i: number) => number) => a.reduce((t, _, i) => t + f(i), 0);
      return sum((i) => (a[i]! - ma) * (b[i]! - mb)) / Math.sqrt(sum((i) => (a[i]! - ma) ** 2) * sum((i) => (b[i]! - mb) ** 2));
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) expect(Math.abs(alike(run[i]!, run[j]!))).toBeLessThan(0.35);
  });

  test('hot they are as they were painted, and cool they are a dark red', () => {
    expect(emberTint(1)).toBe(0xffffff);
    const cool = emberTint(0);
    expect(cool >> 16).toBeGreaterThan(1.4 * ((cool >> 8) & 255));
  });
});

describe('the spark of an open hearth', () => {
  test('is rare, one at a time, and goes out as it rises; the closed stove has none', () => {
    const sheet = (name: string) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as RoomSheet;
    expect([!!sheet('maru-house').fire.spark, !!sheet('pell-shop').fire.spark]).toEqual([true, false]);
    const s = { t: 0, sway: 0, a: 0 };
    let shown = 0;
    let begun = 0;
    let was = 0;
    for (let ms = 0; ms < 300_000; ms += 10) {
      sparkAt(ms, s);
      if (s.a > 0) shown++;
      if (s.a > 0 && was === 0) begun++;
      if (s.a > 0 && was > 0) expect(s.a).toBeLessThanOrEqual(was);
      was = s.a;
    }
    // in five minutes
    expect(begun).toBeGreaterThan(20);
    expect(begun).toBeLessThan(70);
    expect(shown / 30_000).toBeLessThan(0.2);
  });
});

describe('the painted room in play', () => {
  /** A drawn picture that keeps what it was told, and counts the times its place was set. */
  const picture = (frame: string) => {
    const it = { frame, visible: true, alpha: 1, depth: 0, blend: 0, moved: 0, x: 0, y: 0 };
    const self: Record<string, unknown> = Object.assign(it, {
      setOrigin: () => self, setScale: () => self, setRotation: () => self, setTint: () => self, setFrame: () => self, setTexture: () => self,
      setDepth: (v: number) => { it.depth = v; return self; }, setBlendMode: (v: number) => { it.blend = v; return self; }, setAlpha: (v: number) => { it.alpha = v; return self; },
      setVisible: (v: boolean) => { it.visible = v; return self; }, setPosition: (x: number, y: number) => { it.moved++; it.x = x; it.y = y; return self; },
    });
    return it;
  };
  const build = (sheet: string, lit = false, open = true) => {
    const made: ReturnType<typeof picture>[] = [];
    const d = JSON.parse(readFileSync(join(dir, `${sheet}.json`), 'utf8')) as RoomSheet;
    if (!open) delete d.fire.open;
    const png = readPng(join(dir, `${sheet}.png`));
    const uploads: string[] = [];
    const scene = {
      textures: {
        get: () => ({ has: () => true, getSourceImage: () => png }),
        exists: () => false,
        createCanvas: (key: string, w: number, h: number) => {
          let left = 0, top = 0;
          return {
            setFilter() { /* texture sampling needs no browser here */ },
            getContext: () => ({
              createImageData: () => ({ data: new Uint8ClampedArray(4 * w * h) }),
              putImageData() { /* refresh records the upload below */ },
              clearRect() { /* getImageData reads the crop directly */ },
              drawImage(_source: unknown, x: number, y: number) { left = x; top = y; },
              getImageData(_x: number, _y: number, width: number, height: number) {
                const data = new Uint8ClampedArray(4 * width * height);
                for (let y = 0; y < height; y++) {
                  const at = 4 * ((top + y) * png.width + left);
                  data.set(png.data.subarray(at, at + width * 4), y * width * 4);
                }
                return { data };
              },
            }),
            refresh() { if (key.includes(':live:')) uploads.push(key.split(':').at(-1)!); },
          };
        },
      },
      events: { once() { /* the test holds the room open */ } },
      add: { image: (_x: number, _y: number, key: string, frame = key) => { const p = picture(frame); made.push(p); return p; } },
    };
    const room = new HouseRoom(scene as unknown as Phaser.Scene, d, 1);
    room.prepareFlames(lit);
    return { made, room, uploads, of: (frame: string) => made.filter((p) => p.frame === frame) };
  };
  const look = (sun: number, drops = 0): WindowLook => ({ glass: 0xffffff, veil: 0, veilTint: 0, drops, dropTint: 0, mist: 0, mistTint: 0, sun });

  test('is as strong as the sun, with its dust beside it in depth, over the room and under the night', () => {
    const { room, of } = build('pell-shop');
    const shaft = of('shaft')[0]!;
    const dust = of('mote');
    expect(dust).toHaveLength(MOTES);
    expect(shaft.visible || dust.some((m) => m.visible)).toBe(false);
    room.window(look(0.6));
    expect([shaft.visible, shaft.alpha, shaft.blend]).toEqual([true, 0.6, 1]);
    expect(dust.every((m) => m.visible && m.alpha <= 0.6 && m.blend === 1 && m.depth > shaft.depth && m.depth < shaft.depth + 1)).toBe(true);
    expect(dust[0]!.depth).toBeLessThan(SHADE_DEPTH);
  });

  test('is gone with the sun, and its dust is not moved while it is', () => {
    const { room, of } = build('pell-shop');
    room.window(look(1));
    room.step(1000, false, true);
    room.window(look(0, 8));
    const moved = of('mote').map((m) => m.moved);
    room.step(2000, false, true);
    expect([...of('shaft'), ...of('mote')].some((p) => p.visible)).toBe(false);
    expect(of('mote').map((m) => m.moved)).toEqual(moved);
  });

  test('without motion the dust hangs still, in sight', () => {
    const { room, of } = build('pell-shop');
    room.window(look(1));
    const at = of('mote').map((m) => [m.x, m.y]);
    room.step(5000, false, false);
    expect(of('mote').map((m) => [m.x, m.y])).toEqual(at);
    expect(of('mote').some((m) => m.alpha > 0.2)).toBe(true);
  });

  test('a lit house hides its painted fire only where its sheet has an open one to draw in its place', () => {
    const shown = (sheet: string, open: boolean) => { const { room, of } = build(sheet, true, open); room.step(1000, true, true); return [of('fire0')[0]!.visible, room.hearthBurning]; };
    expect(shown('maru-house', true)).toEqual([false, true]);
    expect(shown('maru-house', false)).toEqual([true, true]);
    expect(shown('pell-shop', false)).toEqual([true, true]);
  });

  test('hidden flames send no uploads, and reduced motion holds a pose while wax melts', () => {
    const { room, uploads } = build('maru-house');
    room.step(1000, true, true, 1200, false);
    expect(uploads).toEqual([]);
    room.step(1100, true, false, 1200);
    expect(uploads.splice(0)).toEqual(['hearth', 'candle0', 'candle1']);
    const whole = room.candles.map((c) => c.bytes.slice());
    const breath = room.breath;
    room.step(20_000, true, false, 1200);
    room.step(30_000, true, false, 120, false);
    expect(uploads).toEqual([]);
    room.step(40_000, true, false, 120);
    expect(uploads.splice(0)).toEqual(['candle0', 'candle1']);
    expect(room.breath).toBe(breath);
    expect(room.candles.map((c) => [c.lean, c.down])).toEqual([[0, 4], [0, 4]]);
    expect(room.candles.map((c) => c.bytes)).not.toEqual(whole);
    room.step(50_000, true, false, 1200);
    expect(uploads).toEqual(['candle0', 'candle1']);
    expect(room.candles.map((c) => c.bytes)).toEqual(whole);
  });
});

describe('Maru’s room flames', () => {
  test('the candle is still for most of a minute and moves at its own times', () => {
    const wax = new Uint8ClampedArray(16 * 19 * 4);
    const flame = new Uint8ClampedArray(16 * 5 * 4);
    flame.fill(255);
    const candles = [new CandleFlame(0, wax, flame), new CandleFlame(1, wax, flame)];
    const moving = [0, 0];
    let apart = 0;
    for (let time = 0; time < 60_000; time += 100) {
      candles.forEach((c, i) => {
        c.step(time, 20 * 60, true, true);
        if (c.lean) moving[i]!++;
      });
      if (!!candles[0]!.lean !== !!candles[1]!.lean) apart++;
    }
    expect(moving.every((n) => n > 0 && n < 120)).toBe(true);
    expect(apart).toBeGreaterThan(0);
  });

  test('the night melts whole rows of wax and the next evening starts whole', () => {
    expect(candleWaxLoss(120)).toBeGreaterThan(candleWaxLoss(20 * 60));
    expect(candleWaxLoss(20 * 60)).toBe(0);
    expect(candleWaxLoss(1440 + 20 * 60)).toBe(0);
    // renewed before the lights come on (19:36), so no stub jumps up in the light
    expect([19 * 60, 19 * 60 + 36].map(candleWaxLoss)).toEqual([0, 0]);
    expect(candleWaxLoss(19 * 60 - 1)).toBe(5);
    for (let m = 0; m < 1440; m++) expect(Number.isInteger(candleWaxLoss(m))).toBe(true);
  });

  test('spent wax with nothing painted behind it is clear, so it covers nobody', () => {
    const wax = new Uint8ClampedArray(16 * 19 * 4);
    for (let y = 4; y < 19; y++) for (let x = 0; x < 16; x++) if (y > 6 || (x > (y === 4 ? 4 : 3) && x < (y === 4 ? 8 : 9))) wax.fill(200, (y * 16 + x) * 4, (y * 16 + x) * 4 + 4);
    const c = new CandleFlame(0, wax, new Uint8ClampedArray(16 * 5 * 4));
    c.step(0, 120, false, true);
    for (let y = 4; y <= 6; y++) for (let x = 0; x < 16; x++) expect(c.bytes[(y * 16 + x) * 4 + 3]).toBe(0);
    expect(c.bytes[(12 * 16 + 6) * 4 + 3]).toBe(200);
  });
});
