import { describe, expect, test } from 'vitest';

import map from '../../content/core/map.json';
import { GRADE_FS } from '../src/grade-shader.js';
import { PAINTED_LIGHTS } from '../src/light.js';
import townLight from '../src/painted-town-light.json';
import { MAX_LAMPS, MAX_WINDOWS, type TownLightData, haloGain, lampFall, lampGain, mistShare, ringAt, townDraws, townFrame } from '../src/town-light.js';

/**
 * The town's lights and the evening's mist (valley step F3b): the owner's hours of 30.10, one rule for every lamp, a pool with no rim, a mist that is clear round the figure and thickens to the edges.
 */
const DATA = townLight as unknown as TownLightData;
const FLAT_NIGHT = [0.1725, 0.195, 0.396];
const toUv = (x: number, y: number): [number, number] => [x / 1920, 1 - y / 1080];
/** a frame that holds the whole land picture */
const WHOLE = (x: number, y: number): [number, number] => [x / 2483, 1 - y / 1792];

describe('the hours', () => {
  test('lamps and windows: none by day, half at 17:00, full by 19:00, on all night, mirrored toward the morning', () => {
    const at = (h: number, m = 0) => ringAt(DATA.on, h * 60 + m);
    for (const h of [7, 9, 12, 15, 15.9]) expect(at(Math.floor(h), (h % 1) * 60)).toBe(0);
    expect(at(17)).toBeCloseTo(0.5, 9);
    expect(at(19)).toBe(1);
    for (const h of [20, 23, 0, 3, 4, 5]) expect(at(h)).toBe(1);
    expect(at(6)).toBeCloseTo(0.5, 9);
    expect(at(7)).toBe(0);
    // never goes down toward the evening, and the evening's rise is one line
    let last = -1;
    for (let m = 960; m <= 1140; m += 10) {
      expect(ringAt(DATA.on, m)).toBeGreaterThanOrEqual(last);
      last = ringAt(DATA.on, m);
    }
  });
  test('the mist is off by day (the day frame is untouched), on from the evening, gone by the morning', () => {
    for (const m of [420, 600, 780, 1020, 1110, 1170]) expect(ringAt(DATA.mist.on, m)).toBe(0);
    for (const m of [1230, 1290, 1380, 0, 180, 300]) expect(ringAt(DATA.mist.on, m)).toBe(1);
    expect(ringAt(DATA.mist.on, 360)).toBe(0);
    const day = townFrame(DATA, 'valley-blk2x3', 780, FLAT_NIGHT, toUv, 360, 16 / 9);
    expect(townDraws(day)).toBe(false);
  });
});

describe('one rule for every lamp', () => {
  test('every lamp of the town is one `lamp` row: the frame holds one radius and one gain for all of them', () => {
    const f = townFrame(DATA, 'valley-blk2x3', 1290, FLAT_NIGHT, WHOLE, 1792, 2483 / 1792);
    expect(f.lamps.length).toBe(DATA.scenes['valley-blk2x3']!.lamps.length);
    expect(new Set(f.lamps.map((l) => l[3])).size).toBe(1);
    expect(f.lamps[0]![3]).toBeCloseTo(DATA.lamp.radius / 1792, 9);
    for (const l of f.lamps) expect(l[2]).toBeGreaterThan(0);
    const g = lampGain(FLAT_NIGHT, 1, { scale: ringAt(DATA.lamp.scale, 1290), floor: DATA.lamp.floor });
    for (let c = 0; c < 3; c++) expect(g[c]).toBeCloseTo(Math.min(8, (PAINTED_LIGHTS.lamp.lamp[c]! * PAINTED_LIGHTS.lamp.strength * ringAt(DATA.lamp.scale, 1290)) / Math.max(DATA.lamp.floor, FLAT_NIGHT[c]!)), 9);
    expect(f.lamps.length).toBeLessThanOrEqual(MAX_LAMPS);
    expect(f.windows.length).toBeLessThanOrEqual(MAX_WINDOWS);
  });
  test('a street lamp gives a little at sunset and its whole light in the dark, never less as the evening goes on', () => {
    let last = 0;
    for (let m = 1020; m <= 1230; m += 10) {
      const v = ringAt(DATA.lamp.scale, m);
      expect(v).toBeGreaterThanOrEqual(last - 1e-12);
      last = v;
    }
    expect(ringAt(DATA.lamp.scale, 1230)).toBe(1);
    expect(ringAt(DATA.lamp.scale, 1110)).toBeLessThan(0.5);
  });
  test('a lamp casts less on a lit ground than on a dark one', () => {
    const day = lampGain([0.9, 0.9, 0.9], 1);
    const night = lampGain(FLAT_NIGHT, 1);
    for (let c = 0; c < 3; c++) expect(day[c]!).toBeLessThan(night[c]!);
    expect(haloGain(FLAT_NIGHT, 1, DATA.window)[0]!).toBeGreaterThan(0);
  });
  test("the pool's fall is one smooth bump: down all the way, no step, and nothing at the edge", () => {
    expect(lampFall(0)).toBe(1);
    expect(lampFall(1)).toBe(0);
    expect(lampFall(1.5)).toBe(0);
    let last = 1;
    let worst = 0;
    const N = 4000;
    for (let i = 1; i <= N; i++) {
      const r = i / N;
      const f = lampFall(r * r);
      expect(f).toBeLessThanOrEqual(last + 1e-12);
      worst = Math.max(worst, last - f);
      last = f;
    }
    // the steepest step between two neighbours 1/4000 of the radius apart: a hard rim would be a jump of most of the pool
    expect(worst).toBeLessThan(0.002);
    // and the slope is nothing at the edge: the last 1% of the radius holds under a millionth of the pool
    expect(lampFall(0.99 ** 2)).toBeLessThan(1e-5);
  });
});

describe('only the lights that can touch the frame are sent', () => {
  test('a frame looking away from the town holds none; one that holds the whole land holds them all; a light just outside keeps its halo in', () => {
    const away = (x: number, y: number): [number, number] => [(x - 5000) / 1920, 1 - y / 1080];
    const none = townFrame(DATA, 'valley-blk2x3', 1290, FLAT_NIGHT, away, 360, 16 / 9);
    expect(none.lamps.length + none.windows.length).toBe(0);
    expect(townDraws(none)).toBe(true);   // the mist still draws
    const all = townFrame(DATA, 'valley-blk2x3', 1290, FLAT_NIGHT, WHOLE, 1792, 2483 / 1792);
    expect(all.windows.length).toBe(Math.min(MAX_WINDOWS, DATA.scenes['valley-blk2x3']!.windows.length));
    // the first window put at x frame heights (left of the frame), the camera's other lights lie far off: its halo reaches in from just outside and not from further
    const w = DATA.scenes['valley-blk2x3']!.windows[0]!;
    const haloR = DATA.window.halo.radius / 360;
    const at = (X: number) => (x: number, y: number): [number, number] => [(x - w[0]! - w[2]! / 2) / 640 + X / (16 / 9), 0.5 - (y - w[1]! - w[3]! / 2) / 360];
    const has = (X: number) => townFrame(DATA, 'valley-blk2x3', 1290, FLAT_NIGHT, at(X), 360, 16 / 9).windows.some((q) => Math.abs(q[0] - X) < 1e-6);
    expect(has(-haloR * 0.9)).toBe(true);
    expect(has(-haloR * 1.1)).toBe(false);
  });
});

describe('the mist', () => {
  const m = DATA.mist;
  test('clear inside the clear radius, thickening without a step to the edge, the same at the same distance', () => {
    expect(mistShare(0, m)).toBe(0);
    expect(mistShare(m.clear, m)).toBe(0);
    let last = 0;
    for (let d = m.clear; d <= m.full + 0.3; d += 0.01) {
      const s = mistShare(d, m);
      expect(s).toBeGreaterThanOrEqual(last - 1e-12);
      expect(s - last).toBeLessThan(0.03);
      last = s;
    }
    expect(mistShare(m.full, m)).toBeCloseTo(m.max, 9);
    expect(mistShare(5, m)).toBeCloseTo(m.max, 9);
  });
  test('the frame carries the mist as the hour times its thickest, round the figure the shader finds', () => {
    const f = townFrame(DATA, 'valley-blk2x3', 1290, FLAT_NIGHT, toUv, 360, 16 / 9);
    expect(f.mist).toBeCloseTo(m.max, 9);
    expect(f.mistClear).toBe(m.clear);
    expect(f.mistFull).toBe(m.full);
  });
});

describe('the table and the shader', () => {
  test('the shader names every uniform the pass sets, one lamp and one window each', () => {
    for (const u of ['uTown', 'uLampGain', 'uHaloGain', 'uGlass', 'uWinCol', 'uMist', 'uMistCol', 'uLampA', 'uWinA', 'uCount']) {
      expect(GRADE_FS).toContain('uniform');
      expect(GRADE_FS).toContain(u);
    }
  });
  test('every light stands inside the land picture, and the quest lantern stands within a tile of a painted lamp', () => {
    const s = DATA.scenes['valley-blk2x3']!;
    for (const [x, y, foot] of s.lamps) expect(x > 0 && x < 2483 && y > 0 && foot > y && foot < 1792).toBe(true);
    for (const [x, y, w, h] of s.windows) expect(x > 0 && x + w < 2483 && y >= 0 && y + h < 1792).toBe(true);
    // the shader tests a lamp's glass only inside its pool (the glass stands above the pool's centre by less than the pool's radius less the glass's own)
    for (const [, y, foot] of s.lamps) expect(foot - y + DATA.glass.radius).toBeLessThan(DATA.lamp.radius);
    const prop = (map as { map: { props: { id?: string; x: number; y: number }[] } }).map.props.find((p) => p.id === 'core/town-lantern')!;
    expect(s.drawnIn).toEqual(['core/town-lantern']);
    // the map is the painting's tiles shifted by the base's ring of one tile; a lamp's foot is about 64 art px under its glass
    const feet = s.lamps.map(([x, , foot]) => [x / 64, foot / 64]);
    const near = feet.filter(([fx, fy]) => Math.hypot(fx! - (prop.x - 1 + 0.5), fy! - (prop.y - 1 + 0.5)) <= 1.2);
    expect(near.length).toBeGreaterThanOrEqual(1);
  });
});
