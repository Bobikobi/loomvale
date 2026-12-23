import { describe, expect, it } from 'vitest';
import { dawnOf, lightRowsOf } from '../src/painted-table';
import { HOUSE_NIGHT, houseHash, houseLit, houseMinutes, houseRanks, houseWindowLights } from '../src/light';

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
    for (let m = HOUSE_NIGHT.dawn; m < HOUSE_NIGHT.lit; m += 7) expect(ids.every((id) => houseLit(id, m, 7) === 0)).toBe(true);
    expect(ids.every((id) => houseLit(id, HOUSE_NIGHT.dawn - 1, 7) === 0)).toBe(true);
  });

  it('lights some houses again after midnight, each spell inside the night', () => {
    const again = ids.map((id) => houseMinutes(id, 7).again).filter((a) => a !== undefined);
    expect(again.length / ids.length).toBeGreaterThan(0.2);
    expect(again.length / ids.length).toBeLessThan(0.4);
    for (const [a, b] of again) {
      expect(a).toBeGreaterThanOrEqual(1440);
      expect(b).toBeLessThanOrEqual(1440 + HOUSE_NIGHT.dawn);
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

  it('holds the profile on a land of a few houses: each goes out in its own slice of the night (houseRanks)', () => {
    for (const n of [6, 8, 12]) {
      let late = 0;
      for (let seed = 1; seed <= 40; seed += 1) {
        const land = ids.slice(seed * 7, seed * 7 + n);
        const ranks = houseRanks(land, seed);
        const lit = (m: number): number => land.filter((id) => houseLit(id, m, seed, ranks.get(id)) === 1).length / n;
        expect(lit(22 * 60 + 30)).toBeGreaterThanOrEqual(0.5);
        expect(lit(22 * 60 + 30)).toBeLessThanOrEqual(0.84);
        // at 01:00 the slices still lit and the spells after midnight (drawn house by house, so one land may have a few at once)
        expect(lit(60)).toBeLessThanOrEqual(0.67);
        late += lit(60) / 40;
        expect(lit(HOUSE_NIGHT.dawn)).toBe(0);
      }
      expect(late).toBeGreaterThanOrEqual(0.15);
      expect(late).toBeLessThanOrEqual(0.35);
    }
  });

  it("gives the valley's 8 houses about 2 in 3 lit at 22:30 and 1 in 4 at 01:00", () => {
    const valley = ['6a15227aab4d', '6d8881128304', '6ea03173f25e', '90b2a96f0fb8', '9d202702e029', 'a7d128923c96', 'b57970513831', 'c5cffaa0109c'];
    const seed = houseHash('valley-v1', 0);
    const ranks = houseRanks(valley, seed);
    const lit = (m: number): number => valley.filter((id) => houseLit(id, m, seed, ranks.get(id)) === 1).length;
    expect(lit(22 * 60 + 30)).toBe(6);
    expect(lit(60)).toBe(2);
    expect(valley.some((id) => houseMinutes(id, seed, ranks.get(id)).again)).toBe(true);
  });

  it("lights a window's pool at its house's share, none for a dark house or out of view", () => {
    const view = { x: 0, y: 0, width: 400, height: 300 };
    const [a, b] = ids;
    const win = [
      { x: 100, y: 100, head: 20, house: a! },
      { x: 5000, y: 100, head: 20, house: a! },
      { x: 120, y: 100, head: 20, house: b! },
    ];
    expect(houseWindowLights(win, 12 * 60, view, 7)).toEqual([]);
    const at = 20 * 60;
    const lights = houseWindowLights(win, at, view, 7);
    expect(lights.every((l) => l.kind === 'window' && l.x < 400 && l.share > 0 && l.share <= 1)).toBe(true);
    expect(lights.map((l) => l.x)).toEqual([100, 120].filter((x) => houseLit(x === 100 ? a! : b!, at, 7) > 0));
  });

  it("puts the last window out when the land's light table turns to day, and follows it when it moves", () => {
    const night = [0.17, 0.2, 0.4];
    const rows = (day: number): { minute: number; amb: number[] }[] => [
      { minute: 0, amb: night },
      { minute: 180, amb: night },
      { minute: 330, amb: night },
      { minute: day, amb: [0.64, 0.64, 0.7] },
      { minute: 780, amb: [0.62, 0.63, 0.66] },
      { minute: 1230, amb: night },
    ];
    expect(dawnOf(rows(390))).toBe(390);
    expect(dawnOf([{ minute: 0, amb: night }])).toBeUndefined();
    expect(dawnOf(lightRowsOf({ id: 'valley-v1' }))).toBe(390);
    // out of order rows are read by minute; a rise at midnight (00:00 a little above an evening row) is no dawn
    expect(dawnOf([...rows(390)].reverse())).toBe(390);
    expect(dawnOf([{ minute: 0, amb: [0.2, 0.22, 0.42] }, { minute: 600, amb: [0.2, 0.22, 0.42] }, { minute: 1300, amb: night }])).toBeUndefined();
    for (const dawn of [390, 260]) {
      const at = dawnOf(rows(dawn))!;
      for (const id of ids.slice(0, 200)) {
        expect(houseLit(id, at, 7, undefined, at)).toBe(0);
        const again = houseMinutes(id, 7, undefined, at).again;
        if (again) expect(again[1]).toBeLessThanOrEqual(1440 + at - HOUSE_NIGHT.fade);
        // a house fades out before the dawn, never cut at it
        expect(houseLit(id, 1440 + at - 1, 7, undefined, at)).toBeLessThan(0.34);
      }
    }
  });
});

