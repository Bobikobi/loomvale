import { describe, expect, it } from 'vitest';
import { HOUSE_NIGHT, houseLit, houseMinutes } from '../src/light';

// fake piece ids: 12 hex, as the land's pieces are named
const ids = Array.from({ length: 600 }, (_, i) => ((i * 2654435761) >>> 0).toString(16).padStart(12, '0').slice(-12));
const share = (minute: number, seed = 7): number => ids.filter((id) => houseLit(id, minute, seed) === 1).length / ids.length;

describe('a house lights by night on its own schedule (L13)', () => {
  it('is the same house lit for every player: the same id and seed give the same minutes', () => {
    for (const id of ids.slice(0, 20)) expect(houseMinutes(id, 7)).toEqual(houseMinutes(id, 7));
    expect(ids.some((id) => JSON.stringify(houseMinutes(id, 7)) !== JSON.stringify(houseMinutes(id, 8)))).toBe(true);
  });

  it('keeps a village profile: about two houses in three lit at 22:30, about one in four at 01:00', () => {
    expect(share(22 * 60 + 30)).toBeGreaterThan(0.6);
    expect(share(22 * 60 + 30)).toBeLessThan(0.78);
    expect(share(60)).toBeGreaterThan(0.15);
    expect(share(60)).toBeLessThan(0.35);
    expect(share(20 * 60)).toBe(1);
  });

  it('lights every house from sunset within the hour, and none by day', () => {
    for (const m of [6 * 60, 12 * 60, 16 * 60 + 59]) expect(ids.every((id) => houseLit(id, m, 7) === 0)).toBe(true);
    expect(ids.every((id) => houseMinutes(id, 7).on >= HOUSE_NIGHT.lit && houseMinutes(id, 7).on < HOUSE_NIGHT.lit + HOUSE_NIGHT.litSpread)).toBe(true);
  });

  it('has every window dark by the night`s end', () => {
    for (let m = HOUSE_NIGHT.dark; m < HOUSE_NIGHT.lit; m += 7) expect(ids.every((id) => houseLit(id, m, 7) === 0)).toBe(true);
    expect(ids.every((id) => houseLit(id, HOUSE_NIGHT.dark - 1, 7) === 0)).toBe(true);
  });

  it('lights some houses again after midnight, each spell inside the night', () => {
    const again = ids.map((id) => houseMinutes(id, 7).again).filter((a) => a !== undefined);
    expect(again.length / ids.length).toBeGreaterThan(0.2);
    expect(again.length / ids.length).toBeLessThan(0.4);
    for (const [a, b] of again) {
      expect(a).toBeGreaterThanOrEqual(1440);
      expect(b).toBeLessThanOrEqual(1440 + HOUSE_NIGHT.dark);
      expect(b - a).toBeGreaterThanOrEqual(HOUSE_NIGHT.spellMin);
    }
  });

  it('fades over minutes, never a flicker: one minute moves a house by a third at most, and it goes out once before any spell', () => {
    for (const id of ids.slice(0, 80)) {
      let last = houseLit(id, HOUSE_NIGHT.lit - 1, 7);
      let rises = 0;
      for (let k = 0; k <= 13 * 60; k += 1) {
        const v = houseLit(id, HOUSE_NIGHT.lit + k, 7);
        expect(Math.abs(v - last)).toBeLessThanOrEqual(1 / HOUSE_NIGHT.fade + 1e-9);
        if (v > last && last === 0) rises += 1;
        last = v;
      }
      expect(rises).toBe(houseMinutes(id, 7).again ? 2 : 1);
    }
  });
});
