import { describe, expect, it } from 'vitest';
import { applyGrade, gradeAt, IDENTITY_GRADE } from '../src/grade-shader';
import { MIST, MIST_CLEAR, MIST_DAY_TRIALS, mistMoreOf, mistOver, mistShader, mistTonesAt, throughGrade } from '../src/mist-form';
import { lightRowsOf } from '../src/painted-table';
import { DEFAULT_WIND } from '../src/wind';

const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
const shownAt = (minute: number) => {
  const g = gradeAt(rows, minute);
  const t = mistTonesAt(rows, minute);
  return { light: applyGrade(t.light, g).map((v) => v * 255), shade: applyGrade(t.shade, g).map((v) => v * 255) };
};

describe('the valley\'s mist (public #1307)', () => {
  it('its two tones show on the screen as the hour\'s own: cream at 10:00, a dim warm grey at 19:30', () => {
    const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(Math.abs(v - want[i]!), `${got} against ${want}`).toBeLessThan(3));
    const day = shownAt(600);
    near(day.light, [237, 232, 227]);
    near(day.shade, [163, 160, 157]);
    const dusk = shownAt(1170);
    near(dusk.light, [196, 176, 156]);
    near(dusk.shade, [108, 97, 86]);
  });

  it('is as light through the middle of the day as in the morning: under the ground\'s own noon light it read as smoke (the look lead, 22.12)', () => {
    const luma = (c: number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
    const morning = shownAt(600);
    for (const minute of [660, 720, 780]) {
      const now = shownAt(minute);
      expect(luma(morning.light) - luma(now.light), `the bank at ${minute}`).toBeLessThan(10);
      expect(luma(morning.shade) - luma(now.shade), `its shade at ${minute}`).toBeLessThan(10);
    }
  });

  it('is a night\'s mist by night: under the fog\'s own floor the whole frame read as a grey day with a lamp in it (the look lead, 22.12)', () => {
    const luma = (c: number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
    const bank = (minute: number) => luma(shownAt(minute).light);
    // under half of 19:30's light, yet still a bank over the dark ground, not a black veil
    for (const minute of [1230, 1290, 1350, 1410, 120, 300]) {
      expect(bank(minute), `the bank at ${minute}`).toBeLessThan(90);
      expect(bank(minute), `the bank at ${minute}`).toBeGreaterThan(55);
    }
    // it goes down with the evening's light, no ten minutes of the clock take a third of it
    for (let minute = 1170; minute < 1350; minute += 10) {
      expect(bank(minute + 10), `after ${minute}`).toBeLessThan(bank(minute) + 0.5);
      expect(bank(minute + 10), `after ${minute}`).toBeGreaterThan(bank(minute) * 0.67);
    }
    // and it turns blue: more blue than red once it is dark
    const late = shownAt(1410).light;
    expect(late[2]! - late[0]!).toBeGreaterThan(10);
  });

  it('a row with no grade draws the colour as it is wanted', () => {
    expect(throughGrade([0.2, 0.4, 0.6], IDENTITY_GRADE)).toEqual([0.2, 0.4, 0.6]);
  });

  it('is three mists, each with a way, a pace, a size and a tone of its own (the owner, 22.12)', () => {
    expect(MIST.sheets).toHaveLength(3);
    for (const of of [(l: (typeof MIST.sheets)[number]) => l.turn, (l: (typeof MIST.sheets)[number]) => l.speed, (l: (typeof MIST.sheets)[number]) => l.size]) expect(new Set(MIST.sheets.map(of)).size).toBe(3);
    // the higher, the faster, the brighter, and the more of it is left on a crown; none is faster than a walk (a tile in 364 ms: 176 px a second)
    for (const of of [(l: (typeof MIST.sheets)[number]) => l.speed, (l: (typeof MIST.sheets)[number]) => l.tone[1], (l: (typeof MIST.sheets)[number]) => l.left]) expect(MIST.sheets.map(of)).toEqual(MIST.sheets.map(of).sort((a, b) => a - b));
    for (const l of MIST.sheets) expect(l.speed).toBeLessThan(176 / 10);
    expect(MIST.noises.reduce((s, n) => s + n.share, 0)).toBeCloseTo(1, 6);
  });

  it('leaves the circle round her clear and nothing beyond it: the hole is taken from each field before its cut', () => {
    for (const l of MIST.sheets) {
      // a field of four spreads and more is one point in thirty thousand: in the hole it is under the skirt, so there is no mist
      expect(3 - MIST.hole.deep - l.cut).toBeLessThan(MIST.skirt[0] + 1.2);
    }
    // where the hole lets go the haze alone is a third of the way to a veil, so no gap between banks is open land
    expect(MIST.haze.to).toBeGreaterThan(MIST.hole.to);
    expect(MIST.haze.peak).toBeGreaterThan(0.3);
    expect(MIST_CLEAR).toBeCloseTo(2.1, 6);
  });

  it('reads the noise nine times and the heights once, and none of the lit fog\'s textures', () => {
    const src = mistShader(DEFAULT_WIND, 256);
    expect(src.match(/= noiseN\(/g)).toHaveLength(9);
    expect(src.match(/texture2D\(/g)).toHaveLength(2);
    for (const gone of ['uMask', 'uWall', 'uPlate']) expect(src).not.toContain(gone);
    // each mist's hole and cut stand before its density
    for (const part of src.split('float raw').slice(1)) expect(part.indexOf('away(q)')).toBeLessThan(part.indexOf('float b ='));
  });

  it('a thicker day changes the banks alone: no more reads, the haze and the circle as they are', () => {
    const now = mistShader(DEFAULT_WIND, 256);
    expect(mistShader(DEFAULT_WIND, 256, mistMoreOf(null))).toBe(now);
    const haze = (src: string) => src.split('\n').filter((l) => l.includes('float a =') || l.includes('float t ='));
    for (const word of Object.keys(MIST_DAY_TRIALS)) {
      const src = mistShader(DEFAULT_WIND, 256, mistMoreOf(word));
      expect(src).not.toBe(now);
      expect(src.match(/= noiseN\(/g)).toHaveLength(9);
      expect(src.match(/texture2D\(/g)).toHaveLength(2);
      expect(haze(src)).toEqual(haze(now));
      expect(src.match(/smoothstep\(1\.200000, 3\.000000, away\(q\)\)/g)).toHaveLength(6);
    }
  });

  it('lies over the valley alone, and a measure can take it off', () => {
    expect(mistOver('valley-v1', new Set())).toBe(true);
    expect(mistOver('valley-v1', new Set(['nomist']))).toBe(false);
    for (const land of ['dry-1', 'bone-1', '']) expect(mistOver(land, new Set())).toBe(false);
  });
});
