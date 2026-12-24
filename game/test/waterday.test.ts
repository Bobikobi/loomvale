import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { DAY, dayBody, dayCover, dayHue, type DayNumbers } from '../src/waterday';
import { sunAt, sunTableOf } from '../src/cast';
import { dayLit, dayWeight } from '../src/day-light';
import { lightRowsOf, litAt } from '../src/painted-table';
import { RIM, STILL, STILL_FS, stillFs, stillLightOf } from '../src/waterstill';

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

  test('at a low sun the colour keeps its hue; at the hour it was picked at nothing of that shows', () => {
    const text = dayHue(DAY);
    // after the body, before the colour is lit
    expect(STILL_FS.indexOf(text)).toBeGreaterThan(STILL_FS.indexOf('wChain *= sMid * flow'));
    expect(STILL_FS.indexOf(text)).toBeLessThan(STILL_FS.indexOf('add += uLight * (wCol * wCover'));
    const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
    // the light as the game lays it: the row, then the day's own shade and sun (painted.ts applyLight)
    const at = (minute: number) => {
      const row = litAt(rows, minute);
      return stillLightOf(dayLit(row, sunAt(sunTableOf(undefined), minute), dayWeight(row.elev)));
    };
    // the two terms are gated: the red's share by the high sun, the hold by its own red
    expect(at(780).noon).toBeGreaterThan(DAY.low.gone);
    expect(at(780).hold[0]).toBe(1);
    expect(at(900).noon).toBeGreaterThan(DAY.low.gone);
    expect(at(1050).noon).toBeLessThan(0.01);
    expect(at(1050).hold[0]).toBeLessThan(0.95);
    expect(at(1050).hold[2]).toBeGreaterThan(1.05);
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
