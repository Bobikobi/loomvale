import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { DAY, dayBody, dayCover, dayHue, dayMiddle, dayTint, hueSat, type DayNumbers } from '../src/waterday';
import { sunAt, sunTableOf } from '../src/cast';
import { dayLit, dayWeight } from '../src/day-light';
import { applyGrade, gradeAt } from '../src/grade-shader';
import { type GradedRow, YEAR_EVENINGS, lightRowsOf, litAt, yearEveningRowsOf } from '../src/painted-table';
import { RIM, STILL, STILL_FS, nightOf, stillFs, stillLightOf } from '../src/waterstill';

const THING = [STILL.wet.thing - 1, STILL.wet.thing + 1.5] as const;
/** what the shader does, without its comments and its spaces */
const bare = (glsl: string): string => glsl.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const lookOf = (D: DayNumbers): string => createHash('sha256').update(bare(dayCover(D, RIM) + dayBody(D, THING))).digest('hex').slice(0, 16);

/** the look the owner picked on 24.12 (frame valley-day-lake-1224): a change here is a new look, and needs a new frame picked before the number moves */
const PICKED = 'b9dc647a486c667a';

describe('the lake by day', () => {
  test('is the picked look: its numbers and what the shader does with them', () => {
    expect(lookOf(DAY)).toBe(PICKED);
  });

  test('the lock sees a small change of any part', () => {
    const others: DayNumbers[] = [
      { ...DAY, ramp: { ...DAY.ramp, tones: 5 } },
      { ...DAY, body: { ...DAY.body, drift: 2.4 } },
      { ...DAY, chain: { ...DAY.chain, len: 9 } },
      { ...DAY, shore: { ...DAY.shore, every: 12 } },
    ];
    for (const o of others) expect(lookOf(o)).not.toBe(PICKED);
  });

  test('is skipped whole at full night: the cover, the body and what they add each stand behind the hour', () => {
    expect(bare(dayCover(DAY, RIM))).toMatch(/^float wCover = 0\.0; float wDS = 0\.0; vec3 wOwn = vec3\(0\.0\); if \(uNightK < 1\.0\) \{.*\}$/);
    expect(bare(dayBody(DAY, THING))).toMatch(/^vec3 wCol = vec3\(0\.0\); float wCrest = 0\.0; float wChain = 0\.0; if \(uNightK < 1\.0\) \{.*\}$/);
    // the body belongs to the lights' pass: it comes after the darks' pass has returned
    expect(STILL_FS.indexOf('vec3 wCol')).toBeGreaterThan(STILL_FS.indexOf('gl_FragColor = vec4(darkOut, 1.0);'));
  });

  test("by day the night's streaks, patches, dashes and ripples are not worked out", () => {
    for (const line of ['float n1 = vnoise(', 'float np = vnoise(', 'float dcx = floor(']) {
      const before = STILL_FS.slice(0, STILL_FS.indexOf(line));
      expect(before.slice(before.lastIndexOf('if ('))).toMatch(/^if \(uNightK > 0\.0\) \{/);
    }
    expect(STILL_FS).toContain('if (uNightK > 0.0) rip = ripple(a, t, W)');
  });

  // the light as the game lays it: the row, then the day's own shade and sun (painted.ts applyLight)
  const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' }) as GradedRow[];
  const lightOf = (minute: number) => {
    const row = litAt(rows, minute);
    return stillLightOf(dayLit(row, sunAt(sunTableOf(undefined), minute), dayWeight(row.elev)));
  };
  const step = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  /** The lake's middle colour on the screen at a minute through a grade: its own tint, over the painted water that takes its place in the dark, through the grade. */
  const seenAt = (graded: Parameters<typeof gradeAt>[0], minute: number, wisp = false): { hue: number; sat: number } => {
    const l = lightOf(minute);
    const grade = gradeAt(graded, minute);
    const night = nightOf(l.light);
    const tint = night < 1 ? dayTint(DAY, l, (c) => applyGrade(c, grade)) : [1, 1, 1];
    // a wisp: a lighter tone with the whole of the second hue
    const k = 1.04;
    const pale = [DAY.tint.rgb[0] * k, DAY.tint.rgb[1] * k, DAY.tint.rgb[2] * k];
    pale[0] = pale[0]! + (Math.min(pale[0]!, DAY.low.red * pale[1]!) - pale[0]!) * (1 - step(0, DAY.low.gone, l.noon));
    const c = wisp ? pale : dayMiddle(DAY, l.noon);
    const painted = [0.02, 0.24, 0.35];
    const [hue, sat] = hueSat(applyGrade(c.map((x, i) => x * l.light[i]! * tint[i]! * (1 - night) + painted[i]! * l.light[i]! * l.hold[i]! * night) as [number, number, number], grade));
    return { hue, sat };
  };
  const quarters = (from: number, to: number): number[] => Array.from({ length: (to - from) / 15 + 1 }, (_, i) => from + 15 * i);
  const land = { id: 'valley-v1', hourset: 'river' };

  test('the hour turns the colour after the body and before it is lit; at the hour it was picked at nothing of that shows', () => {
    const text = dayHue(DAY);
    expect(STILL_FS.indexOf(text)).toBeGreaterThan(STILL_FS.indexOf('wChain *= sMid * flow'));
    expect(STILL_FS.indexOf(text)).toBeLessThan(STILL_FS.indexOf('add += uLight * (wCol * wCover'));
    expect(lightOf(780).noon).toBeGreaterThan(DAY.low.gone);
    // the held colour is the picked hour's own, so the tint there is exactly 1
    const at13 = hueSat(applyGrade(dayMiddle(DAY, lightOf(780).noon).map((x, i) => x * lightOf(780).light[i]!) as [number, number, number], gradeAt(rows, 780)));
    expect.soft(at13[0]).toBeCloseTo(DAY.hue.high[0], 1);
    expect.soft(at13[1]).toBeCloseTo(DAY.hue.high[1], 2);
    expect(dayTint(DAY, lightOf(780), (c) => applyGrade(c, gradeAt(rows, 780)))).toEqual([1, 1, 1]);
  });

  test('from 10:00 to 17:30 the lake keeps its teal, and its wisps are no greyer than at 13:00', () => {
    const noon = seenAt(rows, 780).sat - seenAt(rows, 780, true).sat;
    let last = seenAt(rows, 600).hue;
    for (const m of quarters(600, 1050)) {
      const { hue, sat } = seenAt(rows, m);
      expect(hue, `hue at ${m}`).toBeGreaterThan(175);
      expect(hue, `hue at ${m}`).toBeLessThan(182);
      expect(sat, `saturation at ${m}`).toBeGreaterThan(0.5);
      expect(Math.abs(hue - last), `turn at ${m}`).toBeLessThan(6);
      expect(sat - seenAt(rows, m, true).sat, `wisps at ${m}`).toBeLessThan(noon + 0.03);
      last = hue;
    }
  });

  test('in the morning the night leaves the lake slowly, one way', () => {
    const dawn = quarters(345, 480).map((m) => seenAt(rows, m));
    for (const [i, q] of dawn.entries()) {
      expect(q.sat).toBeGreaterThan(0.5);
      if (i === 0) continue;
      const turn = dawn[i - 1]!.hue - q.hue;
      expect(turn).toBeGreaterThan(-1);
      expect(turn).toBeLessThan(6);
    }
  });

  test.each(YEAR_EVENINGS)('on a %s evening the lake goes one way from teal to the night, with no slate and no green on the way', (name) => {
    const graded = yearEveningRowsOf(land, name);
    const eve = quarters(1050, 1230).map((m) => seenAt(graded, m));
    let most = 0;
    for (const [i, q] of eve.entries()) {
      expect(q.sat, `saturation at ${1050 + 15 * i}`).toBeGreaterThan(0.45);
      expect(most - q.hue, `back at ${1050 + 15 * i}`).toBeLessThan(3);
      if (i > 0) expect(Math.abs(q.hue - eve[i - 1]!.hue), `turn at ${1050 + 15 * i}`).toBeLessThan(6);
      most = Math.max(most, q.hue);
    }
  });

  test('the cover and the body declare no uniform and no texture: the one value of the hour is uDay', () => {
    const own = dayCover(DAY, RIM) + dayBody(DAY, THING);
    expect(own).not.toContain('uniform');
    expect([...own.matchAll(/texture2D\((\w+)/g)].map((m) => m[1])).toEqual(['uPlate']);
  });

  test('takes its numbers from the object, each one a number the shader can read', () => {
    const fs = stillFs(STILL, { ...DAY, cover: { ...DAY.cover, to: 31 } });
    expect(fs).toContain('smoothstep(6.0, 31.0, wDS)');
    expect(dayCover(DAY, RIM) + dayBody(DAY, THING)).not.toMatch(/NaN|undefined|Infinity|\de-\d/);
  });
});
