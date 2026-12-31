import { describe, expect, it } from 'vitest';
import { easeStrength, fireBurn, fireStrength } from '../src/fire-strength';
import { FLAME_LIFE_LOOK, FlameLife } from '../src/flame-life';
import { lightNow, PAINTED_LIGHTS, paintedPoolTexel } from '../src/light';
import { type BoxInputs, type BoxTexels, fillBoxAll, fillBoxQuick } from '../src/pool-box';

const STEP = 1000 / 60;
/** half the pool's box, texels (painted-pool.ts): 133 */
const HALF = 133;

interface At { t: number; strength: number; burn: number; level: number; lean: number }

/** One fire over `seconds`: its wood, the flare and the rain by the second, its strength eased as the world eases it. */
function burnOver(seconds: number, fuel: (s: number) => number, rain: (s: number) => number = () => 0, flare: (s: number) => number = () => 0, wind: (s: number) => number = () => 0): At[] {
  const life = new FlameLife(7, 4);
  const out: At[] = [];
  let strength = fireStrength(fuel(0));
  for (let t = 0; t < seconds * 1000; t += STEP) {
    const s = t / 1000;
    strength = easeStrength(strength, fireStrength(fuel(s)), STEP);
    life.step(1000 + t, wind(s), rain(s), flare(s), strength);
    out.push({ t, strength, burn: life.burn, level: life.level, lean: life.lean });
  }
  return out;
}

const steps = (run: At[], of: (a: At) => unknown): number => run.reduce((n, a, i) => n + (i > 0 && of(a) !== of(run[i - 1]!) ? 1 : 0), 0);

describe('one strength for a fire and its light', () => {
  it('falls with the flame over a whole burn of four logs, and never rises on the way', () => {
    const run = burnOver(240, (s) => 4 * (1 - s / 230)).slice(30);
    for (let i = 1; i < run.length; i++) {
      expect(run[i]!.strength).toBeLessThanOrEqual(run[i - 1]!.strength + 1e-9);
      expect(run[i]!.burn).toBeLessThanOrEqual(run[i - 1]!.burn + 1e-9);
      expect(run[i - 1]!.burn - run[i]!.burn).toBeLessThanOrEqual(0.15);
    }
    expect(run[0]!.burn).toBeGreaterThan(1.2);
    expect(run.at(-1)!.burn).toBeLessThan(0.2);
  });

  it('rises with a fed log and falls with the rain, as the flame does', () => {
    const fed = burnOver(20, (s) => (s < 8 ? 0.4 : 2), undefined, (s) => (s < 8 ? 0 : Math.max(0, 1 - (s - 8) / 3)));
    const [before, after] = [fed.filter((a) => a.t < 8000).at(-1)!, fed.at(-1)!];
    expect(after.strength).toBeGreaterThan(before.strength);
    expect(after.burn).toBeGreaterThan(before.burn + 0.2);
    for (let i = 60; i < fed.length; i++) expect(Math.abs(fed[i]!.burn - fed[i - 1]!.burn)).toBeLessThan(0.25);
    const wet = burnOver(20, () => 1, (s) => (s < 8 ? 0 : 1));
    expect(wet.at(-1)!.burn).toBeLessThan(wet.filter((a) => a.t < 8000).at(-1)!.burn - 0.15);
  });

  it('is a little over one at one dry log, and nothing with no wood', () => {
    expect(fireBurn(fireStrength(1), 0, 0)).toBeCloseTo(1.06, 5);
    expect(fireBurn(0, 0, 0)).toBe(0);
  });

  it('lays the pool anew at most once a second more than the flicker does, in a storm too', () => {
    const run = burnOver(60, (s) => 3 - s / 30, (s) => 0.5 + 0.5 * Math.sin(s), undefined, (s) => 2 * Math.sin(s / 2));
    expect(steps(run, (a) => `${a.level},${a.burn},${a.lean}`) - steps(run, (a) => a.level)).toBeLessThanOrEqual(60);
  });
});

describe('the pool leans with the wind', () => {
  it('to the side the wind blows, both ways, and stands straight in still air', () => {
    const lean = (wind: number): number => burnOver(8, () => 1, undefined, undefined, () => wind).at(-1)!.lean;
    expect(lean(2.5)).toBe(FLAME_LIFE_LOOK.lean);
    expect(lean(-2.5)).toBe(-FLAME_LIFE_LOOK.lean);
    expect(lean(0)).toBe(0);
  });

  it('with its widest flicker and its hardest lean the lit pool ends inside its box, on every fuel', () => {
    for (const level of [-2, -1, 0, 1, 2]) {
      const R = Math.round(lightNow(PAINTED_LIGHTS.fire, level).radius);
      let last = 0;
      for (let d = 0; d < R; d++) if (Math.round(paintedPoolTexel(HALF + d, HALF - 0.5, HALF, R) * 255) > 0) last = d;
      expect(last + 1 + FLAME_LIFE_LOOK.lean).toBeLessThanOrEqual(HALF);
    }
  });

  it('is the same pool laid aside, with nothing past the edge of its stamp', () => {
    const size = 24;
    const stamp = new Uint8Array(size * size).map((_, i) => 1 + (i % 200));
    const lut = new Uint8Array(1024 * 3).map((_, i) => (i * 7) % 256);
    const flat = new Int8Array(size * size);
    const p: BoxInputs = { size, stamp, lut, ux: flat, uy: flat, st: undefined, x0: 0, y0: 0, shade: [1] } as unknown as BoxInputs;
    const fill = (off: number, by: typeof fillBoxAll): Uint32Array => {
      const b: BoxTexels = { u32: new Uint32Array(size * size) };
      by(b, { ...p, off });
      return b.u32;
    };
    const straight = fill(0, fillBoxAll);
    for (const off of [5, -5]) {
      const aside = fill(off, fillBoxQuick);
      expect(aside).toEqual(fill(off, fillBoxAll));
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const from = x - off;
        expect(aside[y * size + x]).toBe(from < 0 || from >= size ? 0 : straight[y * size + from]);
      }
    }
  });
});
