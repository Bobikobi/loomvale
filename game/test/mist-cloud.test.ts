import { describe, expect, it } from 'vitest';
import { CLOUDS, CLOUD_WAY, WolfCloud, cloudsInView } from '../src/mist-cloud';
import { CLOUD, mistShader } from '../src/mist-form';
import { DEFAULT_WIND } from '../src/wind';

const run = (c: WolfCloud, ms: number, x: number, shown: boolean): void => {
  for (let t = 0; t < ms; t += 20) c.step(20, x, 100, shown);
};

describe('the dark cloud in the mist round a wolf', () => {
  it('gathers while the eye shows and fades slowly once it is covered', () => {
    const c = new WolfCloud();
    run(c, 400, 0, false);
    expect(c.strength).toBe(0);
    c.step(20, 0, 100, true);
    expect(c.strength).toBeLessThan(0.01);
    run(c, CLOUD_WAY.gather, 0, true);
    expect(c.strength).toBe(1);
    run(c, CLOUD_WAY.gather / 2, 0, false);
    expect(c.strength).toBeGreaterThan(0.3);
    run(c, CLOUD_WAY.fade, 0, false);
    expect(c.strength).toBe(0);
  });

  it('comes a little after a walking wolf, never far behind a running one, and starts on the wolf', () => {
    const c = new WolfCloud();
    c.step(20, 500, 100, true);
    expect(c.x).toBe(500);
    let x = 500;
    for (let t = 0; t < 3000; t += 20) c.step(20, (x += 0.6), 100, true);
    expect(x - c.x).toBeGreaterThan(10);
    expect(x - c.x).toBeLessThan(CLOUD_WAY.trail);
    for (let t = 0; t < 1000; t += 20) c.step(20, (x += 8), 100, true);
    expect(x - c.x).toBeCloseTo(CLOUD_WAY.trail, 5);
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
