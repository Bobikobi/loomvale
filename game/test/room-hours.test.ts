import { describe, expect, it } from 'vitest';
import maru from '../painted/rooms/maru-house.json';
import pell from '../painted/rooms/pell-shop.json';
import { windowAt, type RoomSheet } from '../src/house-room';
import { nightAt } from '../src/light';
import { CELL, HOUSES } from '../src/room-house';
import { HOME_BACK_ROWS, HOME_COLS, HOME_ROWS } from '../src/room-home';
import { RoomHour, personDay, roomHour, roomTint } from '../src/room-hours';

const rooms = [
  ...[maru, pell].map((asset) => {
    const sheet = asset as unknown as RoomSheet;
    const house = Object.values(HOUSES).find((h) => h.sheet === sheet.id)!;
    return [{ x: 0, y: house.wall * CELL, w: house.cols * CELL, h: (house.rows - house.wall) * CELL }, windowAt(sheet)] as const;
  }),
  [{ x: 0, y: HOME_BACK_ROWS * 16, w: HOME_COLS * 16, h: (HOME_ROWS - HOME_BACK_ROWS) * 16 }, { x: 13.4, y: 23 }] as const,
];
const [floor, window] = rooms[0]!;

describe('a room lit by the hour', () => {
  it.each([
    [390, [0.80, 0.83, 1.02], [0.9, 0.85, 0.7], 0.55],
    [780, [1, 1, 1], [0.9, 0.85, 0.65], 0.5],
    [1080, [0.96, 0.83, 0.70], [1.0, 0.68, 0.35], 0.6],
  ] as const)('uses the approved numbers at minute %i', (minute, tint, colour, power) => {
    const look = roomHour(minute, floor, window, 1, nightAt(minute))!;
    expect(look.tint).toEqual(tint);
    expect(look.colour).toEqual(colour);
    expect(look.power).toBe(power);
  });

  it('changes each tint and gain channel by at most 1/64 per minute, even at dawn and dusk', () => {
    const channels = (minute: number) => {
      const light = roomHour(minute, floor, window, 1, nightAt(minute));
      return light
        ? [...roomTint(light.tint), ...light.colour.map((v) => v * light.power)]
        : [1, 1, 1, 0, 0, 0];
    };
    for (let m = 1; m <= 1440; m++) {
      const before = channels(m - 1);
      expect(channels(m).every((v, i) => Math.abs(v - before[i]!) <= 1 / 64)).toBe(true);
    }
  });

  it('slides west through four soft panes within every windowed floor', () => {
    for (const [box, pane] of rooms) {
      let centre = Infinity;
      for (let m = 241; m < 1260; m++) {
        const { corners } = roomHour(m, box, pane, 1, nightAt(m))!;
        for (const [x, y] of corners) {
          expect(x).toBeGreaterThanOrEqual(box.x);
          expect(x).toBeLessThanOrEqual(box.x + box.w);
          expect(y).toBeGreaterThanOrEqual(box.y);
          expect(y).toBeLessThanOrEqual(box.y + box.h);
        }
        const next = corners.reduce((sum, [x]) => sum + x / 4, 0);
        if (m > 390 && m <= 1080) expect(next).toBeLessThan(centre);
        else expect(next).toBeLessThanOrEqual(centre);
        centre = next;
      }
      const lean = (m: number) => {
        const [tl, , , bl] = roomHour(m, box, pane, 1, 0)!.corners;
        return bl[0] - tl[0];
      };
      expect(lean(390)).toBeGreaterThan(lean(780));
      expect(lean(780)).toBeCloseTo(1.2, 0);
      expect(lean(1080)).toBeLessThan(0);
    }
  });

  it('has no daylight at night, in a cellar or without a window and fades as the sky covers', () => {
    expect(roomHour(1320, floor, window, 1, 1)).toBeUndefined();
    expect(roomHour(780, floor, window, 1, 0, true)).toBeUndefined();
    expect(roomHour(780, floor, undefined, 1, 0)).toBeUndefined();
    const clear = roomHour(1080, floor, window, 1, 0)!;
    const cloud = roomHour(1080, floor, window, 0.5, 0)!;
    expect(cloud.power).toBe(clear.power / 2);
    expect(cloud.tint[2]).toBeCloseTo((1 + clear.tint[2]) / 2);
    expect(roomHour(1080, floor, window, 0, 0)).toBeUndefined();
  });

  it('brightens soles inside a pane within the body tint’s headroom', () => {
    const look = roomHour(780, floor, window, 1, 0)!;
    const [[left, top], [right], , [bottom, low]] = look.corners;
    const y = top + (low - top) / 4;
    const x = left + (bottom - left) / 4;
    const pane = personDay(look, x + (right - left) / 4, y);
    const bar = personDay(look, x + (right - left) / 2, y);
    expect(pane).toBeGreaterThan(bar);
    expect(pane).toBeLessThanOrEqual(1);
    expect(bar).toBe(personDay(look, floor.x, floor.y));
    expect(personDay(undefined, x, y)).toBe(1);
  });

  it('writes only when the visible inputs change', () => {
    const hour = new RoomHour(floor, window);
    const writes = [];
    for (const [minute, sun, dark] of [
      [779, 1, 0], [779, 1, 0], [779, 0.999, 0], [780, 1, 0], [780, 0.5, 0],
      [1260, 1, 1], [1261, 0.5, 1],
    ] as const) {
      if (hour.step(minute, sun, dark)) writes.push(hour.look);
    }
    expect(writes).toHaveLength(4);
    expect(writes[3]).toBeUndefined();
  });
});
