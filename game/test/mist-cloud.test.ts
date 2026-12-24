import { describe, expect, it } from 'vitest';
import { CLOUDS, CLOUD_WAY, WolfCloud, cloudsInView } from '../src/mist-cloud';
import { CLOUD, mistShader } from '../src/mist-form';
import { DEFAULT_WIND } from '../src/wind';

const run = (c: WolfCloud, ms: number, x: number, shown: boolean): void => {
  for (let t = 0; t < ms; t += 20) c.step(20, x, 100, 0, 0, shown);
};

describe('the dark cloud in the mist round a wolf', () => {
  it('gathers while the eye shows and fades slowly once it is covered', () => {
    const c = new WolfCloud();
    run(c, 400, 0, false);
    expect(c.strength).toBe(0);
    c.step(20, 0, 100, 0, 0, true);
    expect(c.strength).toBeLessThan(0.01);
    run(c, CLOUD_WAY.gather, 0, true);
    expect(c.strength).toBe(1);
    run(c, CLOUD_WAY.gather / 2, 0, false);
    expect(c.strength).toBeGreaterThan(0.3);
    run(c, CLOUD_WAY.fade, 0, false);
    expect(c.strength).toBe(0);
  });

  it('stands on the eye while the wolf walks, runs, bobs its head and turns: never past 0.3 of a tile from it, and with no jump of the whole way at a turn', () => {
    const c = new WolfCloud();
    let x = 500;
    let far = 0;
    let jump = 0;
    let was: number | undefined;
    for (let t = 0; t < 6000; t += 20) {
      x += t < 3000 ? 0.6 : 8;
      // the eye is ahead of the feet, then over them, then ahead the other way
      const ex = t < 2000 ? 40 : t < 4000 ? 0 : -40;
      const ey = -36 + (t % 400 < 200 ? 0 : 2);
      c.step(20, x, 100, ex, ey, true);
      far = Math.max(far, Math.hypot(c.x - (x + ex), c.y - (100 + ey)));
      if (was !== undefined) jump = Math.max(jump, Math.abs(c.x - x - was));
      was = c.x - x;
    }
    expect(far).toBeLessThanOrEqual(CLOUD_WAY.off + 1e-9);
    expect(CLOUD_WAY.off).toBeLessThan(0.3 * 64);
    expect(jump).toBeLessThan(40);
    // walking straight there is no trail at all
    expect(c.x).toBeCloseTo(x - 40, 1);
  });

  it('keeps its place on the body while the eye is covered, and starts on the eye', () => {
    const c = new WolfCloud();
    c.step(20, 500, 100, 40, -36, true);
    expect([c.x, c.y]).toEqual([540, 64]);
    c.step(20, 520, 100, -999, 999, false);
    expect([c.x, c.y]).toEqual([560, 64]);
  });

  it('counts only the clouds that reach the view, three at most', () => {
    const near = Array.from({ length: 5 }, (_, i) => {
      const c = new WolfCloud();
      run(c, 1200, i * 50, true);
      return c;
    });
    const far = new WolfCloud();
    run(far, 1200, 640 + CLOUD.reach[0] + 1, true);
    const out = new Float32Array(CLOUDS * 3);
    const view = { x: 0, y: 0, w: 640, h: 360 };
    expect(cloudsInView([far], view, CLOUD.reach, out)).toBe(0);
    expect(cloudsInView([far, ...near], view, CLOUD.reach, out)).toBe(CLOUDS);
    expect([...out]).toEqual([0, 100, 1, 50, 100, 1, 100, 100, 1]);
  });

  it('reads no texture the mist does not read already', () => {
    const src = mistShader(DEFAULT_WIND, 256, true);
    expect(src.match(/texture2D\(/g)).toHaveLength(2);
    expect(src).toContain('if (uClouds > 0.5)');
    expect(mistShader(DEFAULT_WIND, 256, false)).not.toContain('uCloud');
  });
});
