import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { DAY, dayBody, dayCover, dayHue, type DayNumbers } from '../src/waterday';
import { sunAt, sunTableOf } from '../src/cast';
import { dayLit, dayWeight } from '../src/day-light';
import { applyGrade, gradeAt } from '../src/grade-shader';
import { lightRowsOf, litAt } from '../src/painted-table';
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
  const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
  const lightOf = (minute: number) => {
    const row = litAt(rows, minute);
    return stillLightOf(dayLit(row, sunAt(sunTableOf(undefined), minute), dayWeight(row.elev)));
  };
  const step = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  test('the hour turns the colour after the body and before it is lit; at the hour it was picked at nothing of that shows', () => {
    const text = dayHue(DAY);
    expect(STILL_FS.indexOf(text)).toBeGreaterThan(STILL_FS.indexOf('wChain *= sMid * flow'));
    expect(STILL_FS.indexOf(text)).toBeLessThan(STILL_FS.indexOf('add += uLight * (wCol * wCover'));
    // the two ways are gated: the low sun's by the high sun, the hold by its own red
    expect(lightOf(780).noon).toBeGreaterThan(DAY.low.gone);
    expect(lightOf(780).hold[0]).toBe(1);
    expect(lightOf(900).noon).toBeGreaterThan(DAY.low.gone);
    expect(lightOf(1050).noon).toBeLessThan(0.01);
  });

  test('the lake turns slowly from teal toward the night and from the night to teal, one way, and is no grey veil', () => {
    const { low } = DAY;
    // the shader's maths for a low sun (dayHue) on the ramp's lower half, over the painted water that takes its place at dusk, through the hour's grade
    const c = [0.18, 0.39, 0.39] as const;
    const seen = (minute: number): { hue: number; sat: number } => {
      const l = lightOf(minute);
      const mean = (l.light[0] + l.light[1] + l.light[2]) / 3;
      const warm = Math.max(l.warm - low.warm, 0);
      const back = l.dir[0] > 0 ? low.dawn : low.dusk;
      const blue = back[2] * Math.min(1, Math.max(0, (back[0] - mean) / (back[0] - back[1])));
      const eve = [Math.min(c[0], (low.red - low.redWarm * warm) * c[1]), c[1], c[2] * (1 - low.blueWarm * warm * warm + blue)];
      expect(step(0, low.gone, l.noon)).toBe(0);
      const night = nightOf(l.light);
      const painted = [0.02, 0.24, 0.35].map((x, i) => x * l.light[i]! * l.hold[i]!);
      const [r, g, b] = applyGrade(eve.map((x, i) => x * mean * (1 - night) + painted[i]! * night) as [number, number, number], gradeAt(rows, minute));
      const top = Math.max(r, g, b);
      const span = top - Math.min(r, g, b);
      return { hue: top === g ? 120 + (60 * (b - r)) / span : 240 + (60 * (r - g)) / span, sat: span / top };
    };
    const quarters = Array.from({ length: 11 }, (_, i) => seen(1050 + 15 * i));
    for (const [i, q] of quarters.entries()) {
      expect(q.sat).toBeGreaterThan(0.48);
      if (i === 0) continue;
      const turn = q.hue - quarters[i - 1]!.hue;
      expect(turn).toBeGreaterThan(-1);
      expect(turn).toBeLessThan(6);
    }
    // the morning, from the hour the day's water is seen (5:45) to 7:30: the other way round
    const dawn = Array.from({ length: 8 }, (_, i) => seen(345 + 15 * i));
    for (const [i, q] of dawn.entries()) {
      expect(q.sat).toBeGreaterThan(0.48);
      if (i === 0) continue;
      const turn = dawn[i - 1]!.hue - q.hue;
      expect(turn).toBeGreaterThan(-1);
      expect(turn).toBeLessThan(6);
    }
    expect(seen(1170).hue).toBeGreaterThan(178); // 19:30: it stood at 204, a slate blue between two teals
    expect(seen(1170).hue).toBeLessThan(190);
  });

  test('brings no uniform and no texture of its own', () => {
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
