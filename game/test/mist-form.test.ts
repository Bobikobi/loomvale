import { describe, expect, it } from 'vitest';
import { applyGrade, gradeAt, IDENTITY_GRADE } from '../src/grade-shader';
import { MIST, MIST_CLEAR, MIST_DAY, mistDayAt, mistForce, mistOver, mistShader, mistTonesAt, throughGrade } from '../src/mist-form';
import { lightRowsOf, YEAR_EVENINGS, yearEveningRowsOf } from '../src/painted-table';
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
    // 163, 160, 157 until 24.12.2026: under the day's refitted grade that shade left thin mist up to 16 of 255 too red over water and leaves, so the red was taken off it (look lead, 24.12.2026)
    near(day.shade, [153, 162, 153]);
    const dusk = shownAt(1170);
    near(dusk.light, [173, 156, 154]);
    near(dusk.shade, [124, 112, 110]);
  });

  it('shows the colours a row names, and runs a straight line to the next row\'s own, whichever of the two names them', () => {
    const named = rows.find((r) => r.minute === 690)!;
    expect(named.mist).toBeDefined();
    expect(rows.find((r) => r.minute === 780)!.mist).toBeUndefined();
    const at690 = shownAt(690);
    const at780 = shownAt(780);
    for (const k of ['light', 'shade'] as const) {
      at690[k].forEach((v, c) => expect(Math.abs(v - named.mist![k][c]! * 255), `${k} at 11:30`).toBeLessThan(0.5));
      // 12:15 is the middle of the two
      shownAt(735)[k].forEach((v, c) => expect(Math.abs(v - (at690[k][c]! + at780[k][c]!) / 2), `${k} at 12:15`).toBeLessThan(0.5));
      // and no minute steps where a named row meets one without
      for (let m = 421; m <= 1080; m++) shownAt(m)[k].forEach((v, c) => expect(Math.abs(v - shownAt(m - 1)[k][c]!), `${k} at ${m}`).toBeLessThan(1));
    }
  });

  it('works its colours out from the light where no row names them', () => {
    const bare = rows.map(({ mist: _, ...r }) => r) as typeof rows;
    for (const minute of [0, 330, 450, 780, 1170, 1290]) expect(mistTonesAt(rows, minute)).toEqual(mistTonesAt(bare, minute));
  });

  it('goes through the grade of the day\'s own evening: no evening turns it blue', () => {
    const evenings = YEAR_EVENINGS.map((n) => yearEveningRowsOf({ id: 'valley-v1', hourset: 'river' }, n));
    for (const minute of [1080, 1110, 1140, 1170]) {
      for (const own of [rows, ...evenings]) {
        const t = mistTonesAt(rows, minute, false, own);
        for (const tone of [t.light, t.shade]) {
          const [r, , b] = applyGrade(tone, gradeAt(own, minute)).map((v) => v * 255);
          expect(b! - r!, `${minute}`).toBeLessThan(6);
        }
      }
    }
    // the calm evening's tones under the overcast evening's grade: what the mist showed before it read its own
    const [r, , b] = applyGrade(mistTonesAt(rows, 1110).light, gradeAt(yearEveningRowsOf({ id: 'valley-v1', hourset: 'river' }, 'autumn-overcast'), 1110)).map((v) => v * 255);
    expect(b! - r!).toBeGreaterThan(40);
  });

  it('is thicker by day than by night: the banks fill, the circle and the haze keep their form', () => {
    expect(MIST_DAY).toEqual({ peak: 0.5, heart: 0.5, lift: 0.1 });
    const [peak, heart, lift] = mistForce(1);
    expect(peak).toBe(0.5);
    expect(heart).toBeCloseTo(1 / 0.7, 9);
    expect(lift).toBe(0.1);
  });

  it('is as thick by night as in the picked picture (23.12.2026), whatever the day has', () => {
    for (const minute of [1230, 1290, 1350, 1439, 0, 120, 240]) expect(mistDayAt(rows, minute), `${minute}`).toBe(0);
    for (const minute of [600, 720, 960, 1170]) expect(mistDayAt(rows, minute), `${minute}`).toBe(1);
    const picked = [0, 1 / 1.2, 0];
    for (const day of [MIST_DAY, { peak: 0, heart: 0, lift: 0 }, { peak: 0.65, heart: 0.6, lift: 0.25 }]) mistForce(0, day).forEach((v, k) => expect(v).toBeCloseTo(picked[k]!, 9));
    expect(MIST.sheets.map((l) => [l.cut, l.peak])).toEqual([[-0.6505, 0.75], [-0.0373, 0.8], [0.7427, 0.78]]);
    expect([MIST.heart, MIST.skirt, MIST.share, MIST.haze.peak]).toEqual([[-0.1, 1.1], [-0.75, -0.15], 0.45, 0.36]);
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
    // whatever the grade of a row does to a pale colour: the rows refitted on 23.12 showed 20:30 at 95
    for (let minute = 1230; minute < 1440; minute += 10) expect(bank(minute), `the limit at ${minute}`).toBeLessThan(MIST.night.most * 255 + 1);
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

  it('without its kept fields, reads the noise nine times and the heights once, and none of the lit fog\'s textures', () => {
    const src = mistShader(DEFAULT_WIND, 256, false);
    expect(src.match(/= noiseN\(/g)).toHaveLength(9);
    expect(src.match(/texture2D\(/g)).toHaveLength(2);
    for (const gone of ['uMask', 'uWall', 'uPlate']) expect(src).not.toContain(gone);
    // each mist's hole and cut stand before its density
    for (const part of src.split('float raw').slice(1)) expect(part.indexOf('away(q)')).toBeLessThan(part.indexOf('float b ='));
  });

  it('lies over the valley alone, and a measure can take it off', () => {
    expect(mistOver('valley-v1', new Set())).toBe(true);
    expect(mistOver('valley-v1', new Set(['nomist']))).toBe(false);
    for (const land of ['dry-1', 'bone-1', '']) expect(mistOver(land, new Set())).toBe(false);
  });
});
