import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as Phaser from 'phaser';
import { describe, expect, test } from 'vitest';

import type { CandleFlame } from '../src/room-flames';
import { type RoomSheet, houseHazes, houseKey, pictureBox } from '../src/house-room';
import { CAST_DEPTH, COVER_DEPTH, FAR_SIDE, HAZE_DEPTH, RoomAir, castOf, castShape, hazeAt, hazeBox, hazeUnder, puffAt, sideShare, speckAt } from '../src/room-air';
import { BODY, HOUSES } from '../src/room-house';
import { GLOW_DEPTH, STRIKE_DEPTH } from '../src/room-shade';
import { shareTint, sideTint } from '../src/room-skin';

const sheetOf = (name: string): RoomSheet => JSON.parse(readFileSync(join(__dirname, '..', 'painted', 'rooms', `${name}.json`), 'utf8')) as RoomSheet;

/** A drawn picture or a container that keeps what it was told. */
const drawn = (frame: string) => {
  const it = { frame, visible: true, alpha: 1, depth: 0, blend: 0, x: 0, y: 0, set: 0 };
  const self: Record<string, unknown> = Object.assign(it, {
    setOrigin: () => self, setScale: () => self, setTint: () => self, setDisplaySize: () => self, setRotation: () => self,
    setDepth: (v: number) => { it.depth = v; return self; }, setBlendMode: (v: number) => { it.blend = v; return self; }, setAlpha: (v: number) => { it.alpha = v; it.set++; return self; },
    setVisible: (v: boolean) => { it.visible = v; return self; }, setPosition: (x: number, y: number) => { it.x = x; it.y = y; return self; },
  });
  return it;
};

function build(name: string) {
  const d = sheetOf(name);
  const made: ReturnType<typeof drawn>[] = [];
  const add = (frame: string) => { const p = drawn(frame); made.push(p); return p; };
  let pictures = 0;
  const known = new Set<string>();
  const canvas = { getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => undefined }), add: () => undefined, refresh: () => undefined, setFilter: () => undefined };
  const scene = {
    textures: { exists: (k: string) => known.has(k), createCanvas: (k: string) => { pictures++; known.add(k); return canvas; }, get: () => ({ has: () => false, add: () => undefined }) },
    add: { image: (_x: number, _y: number, _k: string, frame: string) => add(frame), container: () => add('floor') },
  };
  const make = () => RoomAir.make(scene as unknown as Phaser.Scene, d, houseKey(d.id), houseHazes(d), 68, pictureBox(d), 3)!;
  return { made, air: make(), make, pictures: () => pictures, of: (f: string) => made.filter((p) => p.frame.startsWith(f)) };
}

describe.each(Object.values(HOUSES).map((h) => h.sheet))('the air of %s', (name) => {
  const d = sheetOf(name);
  const hazes = houseHazes(d);
  const box = pictureBox(d);
  const seen = (made: ReturnType<typeof drawn>[]) => made.filter((p) => p.frame !== 'cast' && p.visible && p.alpha > 0);

  test('is thickest by each flame, gone at its edge, and leaves the room far from every flame as it is', () => {
    for (const h of hazes) {
      expect(hazeAt(h, h.x, h.y)).toBeCloseTo(h.strength, 5);
      expect(hazeAt(h, h.x + h.wide, h.y) + hazeAt(h, h.x, h.y - h.up) + hazeAt(h, h.x, h.y + h.down)).toBeCloseTo(0, 9);
    }
    let [clear, all] = [0, 0];
    for (let y = box.y; y < box.y + box.h; y += 2) for (let x = box.x; x < box.x + box.w; x += 2) { all++; if (hazeUnder(hazes, x, y).a === 0) clear++; }
    // never a veil over the room
    expect(clear / all).toBeGreaterThan(0.6);
  });

  test('its pictures together cover less than half the room and lie inside it', () => {
    const boxes = hazes.map((h) => hazeBox(h, box));
    expect(boxes.reduce((n, b) => n + b.w * b.h, 0)).toBeLessThan(6000);
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(box.x);
      expect(b.y).toBeGreaterThanOrEqual(box.y);
      expect(b.x + b.w).toBeLessThanOrEqual(box.x + box.w);
      expect(b.y + b.h).toBeLessThanOrEqual(box.y + box.h);
    }
  });

  test('a candle that leans or burns down moves no haze: each keeps to the place it was cut for', () => {
    const { air, of } = build(name);
    const places = of('haze').map((p) => [p.x, p.y]);
    const low = { lean: 1, down: 6, strength: 0.88 } as CandleFlame;
    air.step(1000, 1, true, true, [low, low], 0.5, true);
    expect(of('haze').map((p) => [p.x, p.y])).toEqual(places);
  });

  test('a cold room is clear by day; at night the haze and the specks lie at one depth in one blend, and the shadows at one depth under what covers them', () => {
    const { air, made, of } = build(name);
    air.step(1000, 0, true, false);
    expect(seen(made)).toEqual([]);
    air.step(1000, 1, true, true);
    expect(of('white')).toHaveLength(d.specks?.length ?? 0);
    expect([...of('haze'), ...of('white')].every((p) => p.visible && p.alpha > 0 && p.blend === 3 && p.depth === HAZE_DEPTH)).toBe(true);
    expect([HAZE_DEPTH > GLOW_DEPTH, HAZE_DEPTH < STRIKE_DEPTH]).toEqual([true, true]);
    expect(of('floor').every((p) => p.depth === CAST_DEPTH && p.blend === 0)).toBe(true);
    expect(of('cover').length).toBeGreaterThan(0);
    expect(of('cover').every((p) => p.visible && p.depth === COVER_DEPTH)).toBe(true);
    air.step(1100, 0, true, false);
    expect(seen(made)).toEqual([]);
  });

  test('the pot steams while the hearth burns, fainter by day', () => {
    const { air, made, of } = build(name);
    const puffs = of('puff');
    expect(puffs).toHaveLength(3);
    air.step(1000, 0, true, true);
    expect(seen(made)).toEqual(puffs);
    const day = puffs.map((p) => p.alpha);

    air.step(1000, 1, true, true);
    for (const [i, puff] of puffs.entries()) {
      const at = { t: 0, a: 0 };
      puffAt(i, 1000, at);
      expect(puff.alpha).toBe(at.a * (d.pot?.steam ?? 1));
      expect(day[i]).toBeLessThan(puff.alpha);
    }

    air.step(1000, 0, true, true);
    expect(seen(made)).toEqual(puffs);
    air.step(1000, 0, true, false);
    expect(seen(made)).toEqual([]);
  });

  test('its picture is made once for all visits, and between two steps of the flame nothing is set', () => {
    const { air, make, pictures, made } = build(name);
    make();
    expect(pictures()).toBe(1);
    air.step(750, 1, true, true);
    const set = made.map((p) => p.set);
    air.step(790, 1, true, true);
    expect(made.map((p) => p.set)).toEqual(set);
  });

  test('without motion it hangs still, in sight', () => {
    const { air, of } = build(name);
    air.step(5000, 1, false, true);
    const at = () => [...of('white'), ...of('puff')].map((p) => [p.x, p.y, p.alpha]);
    const was = at();
    air.step(9000, 1, false, true);
    expect(at()).toEqual(was);
    expect(of('white').every((p) => p.visible && p.alpha > 0.1)).toBe(true);
  });

  test('what throws a shadow is a thing of the room, and what covers one lies in its picture', () => {
    for (const t of (d.throws ?? [])) expect(d.objects.map((o) => o.id)).toContain(t.id);
    for (const [x, y, w, h] of d.cover!) expect(x >= 0 && y >= 0 && x + w <= d.room[2] && y + h <= d.room[3]).toBe(true);
  });
});

describe('a shadow of the fire', () => {
  const fire = [100, 60] as const;

  test('falls away from the fire, longer and fainter the farther its thing stands', () => {
    const [by, far] = [castOf(fire, 68, 90, 60, 24), castOf(fire, 68, 60, 60, 24)];
    expect(Math.cos(by.turn)).toBeCloseTo(-1, 5);
    expect(Math.sin(castOf(fire, 68, 100, 80, 24).turn)).toBeCloseTo(1, 5);
    expect(far.long).toBeGreaterThan(by.long);
    expect(far.most).toBeLessThan(by.most);
    expect(castOf(fire, 68, 100 - 95, 60, 24).most).toBe(0);
  });

  test.each(Object.values(HOUSES).map((h) => h.sheet))('ends inside the picture of %s, whoever throws it and wherever they stand', (name) => {
    const d = sheetOf(name);
    const at = (x: number, y: number) => [(x - d.inside[0]) / d.px, (y - d.inside[1]) / d.px] as const;
    const [low, high] = [at(0, 0), at(...d.size)];
    const room = { x: low[0], y: low[1], w: high[0] - low[0], h: high[1] - low[1] };
    const all = (d.throws ?? []).map((t) => ({ spot: at(...t.at), wide: t.wide / d.px, tall: t.tall / d.px }));
    for (let x = 30; x < d.size[0] - 30; x += 20) for (let y = 200; y < 360; y += 20) all.push({ spot: at(x, y), wide: 0.27 * BODY, tall: BODY });
    for (const { spot, wide, tall } of all) {
      const c = castOf(at(...d.fire.floor) as [number, number], 68, spot[0], spot[1], tall, room, wide);
      for (let a = 0; a <= 1; a += 0.1) for (let b = -1.2; b <= 1.2; b += 0.2) {
        if (castShape(a, b) < 0.12) continue;
        const x = c.x + Math.cos(c.turn) * a * c.long - Math.sin(c.turn) * b * wide;
        const y = c.y + (Math.sin(c.turn) * a * c.long + Math.cos(c.turn) * b * wide) * 0.62;
        expect(Math.max(low[0] - x, x - high[0], low[1] - y, y - high[1])).toBeLessThan(0.3);
      }
    }
  });

  test.each(Object.values(HOUSES).map((h) => h.sheet))('of each thing in %s is seen: what covers the shadows leaves more than half of it', (name) => {
    const d = sheetOf(name);
    const at = (x: number, y: number): [number, number] => [(x - d.inside[0]) / d.px, (y - d.inside[1]) / d.px];
    const room = pictureBox(d);
    for (const t of (d.throws ?? [])) {
      const c = castOf(at(...d.fire.floor), 68, ...at(...t.at), t.tall / d.px, room, t.wide / d.px);
      let [all, seen] = [0, 0];
      for (let a = 0; a <= 1; a += 0.05) for (let b = -1.2; b <= 1.2; b += 0.1) {
        const dark = castShape(a, b);
        const x = (c.x + Math.cos(c.turn) * a * c.long) * d.px - Math.sin(c.turn) * b * t.wide + d.inside[0];
        const y = c.y * d.px + (Math.sin(c.turn) * a * c.long * d.px + Math.cos(c.turn) * b * t.wide) * 0.62 + d.inside[1];
        all += dark;
        if (!d.cover!.some(([cx, cy, w, h]) => x >= cx && x < cx + w && y >= cy && y < cy + h)) seen += dark;
      }
      expect(seen / all, t.id).toBeGreaterThan(0.5);
    }
  });

  test('is whole at the foot, softer and wider toward its end, and gone there', () => {
    expect(castShape(0.1, 0)).toBeGreaterThan(0.75);
    expect(castShape(1, 0)).toBe(0);
    expect(castShape(-0.05, 0)).toBe(0);
    expect(castShape(0.1, 0.6)).toBe(0);
    expect(castShape(0.6, 0.6)).toBeGreaterThan(0.2);
  });

  test('of a person is as strong as the fire is now, and stays nothing by day', () => {
    const { air } = build('maru-house');
    air.person(0, 95, 56, BODY, 32, 1, false);
    const whole = air.people[0].alpha;
    air.fireAt(0.6);
    expect(air.people[0].alpha).toBeCloseTo(0.6 * whole, 6);
    air.person(0, 95, 56, BODY, 32, 0, false);
    air.fireAt(0.9);
    expect(air.people[0].alpha).toBe(0);
  });

  test('goes with the night, and one that is hidden from outside stays hidden', () => {
    const { air } = build('maru-house');
    air.person(0, 95, 56, BODY, 32, 0, false);
    expect(air.people[0].alpha).toBe(0);
    air.person(0, 95, 56, BODY, 32, 1, false);
    expect(air.people[0].alpha).toBeGreaterThan(0.6);
    air.people[0].setVisible(false);
    air.person(0, 90, 56, BODY, 32, 1, false);
    air.step(100, 1, true, true);
    expect(air.people[0].visible).toBe(false);
  });
});

describe('the two sides of a person by the fire', () => {
  test("the near one keeps all its colour, the far one goes down to its share at the body's own edge", () => {
    const { left, right } = sideShare(1, 10, 20);
    expect(right).toEqual([1, 1, 1]);
    // the body takes the middle half of its picture: its far edge is a quarter of the way in
    left.forEach((c, i) => expect(c + (1 - c) * 0.25).toBeCloseTo(FAR_SIDE[i]!, 5));
    expect(sideShare(-1, 10, 20)).toEqual({ left: right, right: left });
    expect(sideShare(0, 10, 20).right).toEqual([1, 1, 1]);
  });

  test('one who faces the player keeps the face within 6% of the light they stand in, and is still darker on the far side', () => {
    for (const [name, x, y, frame] of [['pell-shop', 44, 47, 32], ['maru-house', 62, 55, 32]] as const) {
      const { air } = build(name);
      const [faced, turned] = [air.person(1, x, y, BODY, frame, 1, true), air.person(1, x, y, BODY, frame, 1, false)];
      for (let c = 0; c < 3; c++) {
        // the face is the middle of the picture
        expect((faced.left[c]! + faced.right[c]!) / 2).toBeGreaterThanOrEqual(0.94);
        expect(Math.min(faced.left[c]!, faced.right[c]!)).toBeLessThan(1);
        expect(turned.left[c]! + turned.right[c]!).toBeLessThan(faced.left[c]! + faced.right[c]!);
      }
    }
  });

  test('no corner is ever brighter than the share that holds the skin under white', () => {
    for (const share of [1, 0.83, 0.5]) for (const c of [1, 0.9, 0.7]) {
      const [tint, most] = [sideTint(share, [c, c, c]), shareTint(share)];
      expect(tint & 255).toBeLessThanOrEqual(most & 255);
      expect(tint >> 16).toBeLessThanOrEqual(most >> 16);
    }
    expect(sideTint(0.83, [1, 1, 1])).toBe(shareTint(0.83));
  });
});

test('a speck wanders near its place, and a puff of steam rises from nothing to nothing', () => {
  const s = { x: 0, y: 0, a: 0 };
  const p = { t: 0, a: 0 };
  for (let ms = 0; ms < 60_000; ms += 700) for (let i = 0; i < 8; i++) {
    speckAt(i, ms, s);
    expect(Math.max(Math.abs(s.x), Math.abs(s.y))).toBeLessThanOrEqual(12);
    expect(s.a).toBeGreaterThanOrEqual(0.59);
    expect(s.a).toBeLessThanOrEqual(1);
    puffAt(i % 3, ms, p);
    expect(p.a).toBeLessThanOrEqual(0.46);
    if (p.t < 0.001 || p.t > 0.999) expect(p.a).toBeLessThan(0.01);
  }
});
