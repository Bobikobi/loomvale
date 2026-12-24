import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { type RoomSheet, houseLights, pictureBox } from '../src/house-room';
import { CELL, HOUSES, houseBlocked, houseStairsTop } from '../src/room-house';
import { SHADE_FAR, shadeUnder } from '../src/room-shade';

const dir = join(__dirname, '..', 'painted', 'rooms');
/** What the walk map calls a piece, by its row in the house's sheet; the chimney is part of the wall and has no row. */
const ROW: Readonly<Record<string, string>> = {
  map: 'maru_map', bed: 'house_bed', window: 'house_window', desk: 'maru_desk', bucket: 'water_bucket', 'coat pegs': 'peg_rail', stairs: 'stair_rail', post: 'house_post', 'low wall, up the room': 'low_wall_side',
  'low wall, along the front': 'low_wall_front', jar: 'tall_jar', sack: 'grain_sack', hearth: 'stone_hearth', mat: 'woven_floor_mat', 'broom and jug': 'broom',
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
    const frames = [d.room, d.daylight.frame, d.window.glass, d.window.veil, d.window.drop, d.lantern.lit, ...d.fire.frames, ...d.candles.map((c) => c.frame), ...d.stand.map((s) => s.frame), ...d.objects.map((o) => o.frame)];
    for (const f of frames) expect(inside(f, [0, 0, wide, high])).toBe(true);
  });

  test('every object is a row with an id of its own, a name, a foot, fixed or not, its frame and its source; what stands on another lies in that one\'s frame', () => {
    expect(d.objects.length).toBeGreaterThan(80);
    expect(new Set(d.objects.map((o) => o.id)).size).toBe(d.objects.length);
    const stand = new Map(d.stand.map((s) => [s.id, s.frame]));
    for (const o of d.objects) {
      expect(o.name.length).toBeGreaterThan(2);
      expect(o.foot).toHaveLength(2);
      expect(typeof o.fixed).toBe('boolean');
      expect(o.from).toMatch(/^(approved|older)$/);
      if (o.on) expect(d.objects.some((h) => h.id === o.on)).toBe(true);
      expect(inside(o.frame, stand.get(o.on ?? o.id) ?? d.room), o.id).toBe(true);
    }
  });

  test('the walk map and the rows agree on what is fixed, and every piece of the map has its row', () => {
    const rows = new Map(d.objects.map((o) => [o.id, o]));
    for (const p of house.pieces) {
      if (p.name === 'chimney') continue;
      const row = rows.get(ROW[p.name] ?? p.name.replaceAll(' ', '_'));
      expect(row, p.name).toBeDefined();
      expect(row!.fixed, p.name).toBe(p.fixed === true);
    }
  });

  test('the walk map lies inside the picture, and coming up the stairs the player stands on free floor beside them', () => {
    const box = pictureBox(d);
    expect(box.x + box.w).toBeGreaterThan(house.cols * CELL);
    expect(box.y + box.h).toBeGreaterThan(house.rows * CELL);
    const top = houseStairsTop(house)!;
    expect(houseBlocked(house).has(`${top[0]},${top[1]}`)).toBe(false);
  });

  test('at night the light comes from the fire: the floor before it is lit, the far corner is dark and not black', () => {
    const lights = houseLights(d);
    const [fire] = lights;
    const near = shadeUnder(lights, fire!.x - 12, fire!.y + 12)[0];
    const far = shadeUnder(lights, 4, 84)[0];
    expect(near).toBeGreaterThan(0.9);
    expect(far).toBeLessThan(0.6);
    expect(far).toBeGreaterThanOrEqual(SHADE_FAR[0]);
  });
});
