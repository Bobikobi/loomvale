import { describe, expect, test } from 'vitest';

import { ELF_LIGHT, SMOKE, SMOKE_RULES, SmokeFlight, birthPoints, ELF_OUT, elfShare, puffFade, raceFxOf, smokeHour } from '../src/race-fx';
import { FLAME_LEVELS, PAINTED_LIGHTS, lightDepth, lightNow } from '../src/light';

/** Two bones with a gap between them, 16 x 32. */
const W = 16;
const H = 32;
const body = Uint8Array.from({ length: W * H }, (_, k) => {
  const x = k % W;
  return (x >= 3 && x <= 5) || (x >= 10 && x <= 12) ? 255 : 0;
});
const FRAME = 1000 / 60;
/** world px a frame at the approved pace, 364 ms a tile of 16 world px */
const PACE = (16 * FRAME) / 364;

describe('the trial is off unless it is asked for', () => {
  test('two strengths by the query, nothing else', () => {
    expect([raceFxOf(''), raceFxOf('?racefx=1'), raceFxOf('?debug&racefx=2'), raceFxOf('?racefx=3')]).toEqual([0, 1, 2, 0]);
    expect(ELF_LIGHT[0]).toBe(0);
    expect(SMOKE[0].puffs).toBe(0);
  });
});

describe('the elf light', () => {
  test('is steady: its radius and strength are the same at every flame level', () => {
    for (let l = -FLAME_LEVELS; l <= FLAME_LEVELS; l++) expect(lightNow(PAINTED_LIGHTS.elf, l)).toEqual(lightNow(PAINTED_LIGHTS.elf, 0));
  });
  test('is nothing by day and its own share at night', () => {
    expect(lightDepth({ kind: 'elf', held: true, share: ELF_LIGHT[1] }, 0)).toBe(0);
    expect(lightDepth({ kind: 'elf', held: true, share: ELF_LIGHT[1] }, 1)).toBeCloseTo(ELF_LIGHT[1], 9);
  });
});

describe('the elf light by another light', () => {
  test('is whole away from any, falls evenly, and is gone well before the other is full', () => {
    expect([0, ELF_OUT / 2, ELF_OUT, 1, 1.4].map((l) => elfShare(0.4, l))).toEqual([0.4, 0.2, 0, 0, 0]);
    expect(ELF_OUT).toBeLessThanOrEqual(0.5);
  });
});

describe('the skeleton smoke', () => {
  const points = birthPoints(body, W, H);

  test('is born on the body, at its edges and so in the gap between the bones', () => {
    expect(points.xs.length).toBeGreaterThan(0);
    for (let i = 0; i < points.xs.length; i++) expect(body[points.ys[i]! * W + points.xs[i]!]).toBe(255);
    // halfway down, each bone's two sides and not its middle: the gap's own sides, 5 and 10, among them
    expect([...points.xs].filter((_, i) => points.ys[i] === H / 2)).toEqual([3, 5, 10, 12]);
  });

  for (const flip of [false, true]) {
    test(`starts inside the outline in every frame of a walk${flip ? ', mirrored' : ''}`, () => {
      const f = new SmokeFlight(SMOKE[2].puffs);
      const s = 0.25;
      for (let k = 0; k < 600; k++) {
        f.step(k * FRAME, k * PACE, 0, points, 8, 32, flip ? -s : s, s, 4);
        for (let i = 0; i < f.puffs; i++) {
          const px = Math.floor(f.bornX[i]! / (flip ? -s : s) + 8);
          const py = Math.floor(f.bornY[i]! / s + 32);
          expect(body[py * W + px]).toBe(255);
        }
      }
    });
  }

  test('trails the body by 2 to 6 frames on a walk, and not at all at rest', () => {
    const centre = (pace: number): number => {
      const f = new SmokeFlight(SMOKE[1].puffs);
      let sum = 0;
      let n = 0;
      for (let k = 0; k < 1200; k++) {
        f.step(k * FRAME, k * pace, 0, points, 8, 32, 0.25, 0.25, 4);
        if (k < 120) continue;
        let w = 0;
        let x = 0;
        for (let i = 0; i < f.puffs; i++) {
          const a = puffFade(f.age[i]!);
          w += a;
          x += a * (f.x[i]! - f.bornX[i]!);
        }
        sum += x / w;
        n++;
      }
      return sum / n;
    };
    const lag = (centre(0) - centre(PACE)) / PACE;
    expect(lag).toBeGreaterThanOrEqual(2);
    expect(lag).toBeLessThanOrEqual(6);
    expect(Math.abs(centre(0))).toBeLessThan(0.05);
  });

  test('covers the whole body: each third of its rows gives puffs', () => {
    const f = new SmokeFlight(SMOKE[1].puffs);
    f.step(0, 0, 0, points, 8, 32, 0.25, 0.25, 4);
    const rows = [0, 0, 0];
    for (const y of f.bornY) rows[Math.min(2, Math.floor(((y / 0.25 + 32) / H) * 3))]!++;
    for (const n of rows) expect(n).toBeGreaterThanOrEqual(SMOKE[1].puffs / 6);
  });

  test('stands as thick round plain legs as round a chest full of gaps, on both sides', () => {
    // ribs on the upper half's right side, two plain legs below
    const ribs = Uint8Array.from({ length: W * H }, (_, k) => {
      const x = k % W;
      const y = Math.floor(k / W);
      return y < H / 2 ? (x === 3 || (x >= 7 && x <= 12 && x % 2 === 0) || x === 12 ? 255 : 0) : (x >= 3 && x <= 5) || (x >= 10 && x <= 12) ? 255 : 0;
    });
    const f = new SmokeFlight(SMOKE[1].puffs);
    for (let k = 0; k < 300; k++) {
      f.step(k * FRAME, 0, 0, birthPoints(ribs, W, H), 8, 32, 0.25, 0.25, 4);
      if (k < 60) continue;
      const low = [...f.bornY].filter((y) => y / 0.25 + 32 >= H / 2).length / f.puffs;
      expect(low).toBeGreaterThan(0.4);
      expect(low).toBeLessThan(0.6);
    }
    const left = [...f.bornX].filter((x) => x < 0).length / f.puffs;
    expect(left).toBeGreaterThan(0.25);
    expect(left).toBeLessThan(0.75);
  });

  test('shows past the outline on both sides of the head, the middle and the legs, standing still', () => {
    // the outline hides the first 3 art px off the body; each side's darkness there, over many moments, as light a puff takes (its fade)
    const f = new SmokeFlight(SMOKE[2].puffs);
    const sum = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < 600; k++) {
      f.step(k * FRAME, 0, 0, points, 8, 32, 0.25, 0.25, 4);
      if (k < 60) continue;
      const now = [0, 0];
      for (let i = 0; i < f.puffs; i++) {
        // the bones' ends lie 5 px either way of the middle, a px being one art px here
        const off = Math.abs(f.x[i]! * 4) - 5;
        if (off <= 3) continue;
        const side = f.x[i]! < 0 ? 0 : 1;
        const third = Math.min(2, Math.floor((f.bornY[i]! / 0.25 + 32) / (H / 3)));
        sum[third * 2 + side]! += puffFade(f.age[i]!);
        now[side]! += puffFade(f.age[i]!);
      }
      expect(Math.min(...now)).toBeGreaterThan(0);
    }
    const mean = sum.reduce((a, b) => a + b, 0) / sum.length;
    for (const v of sum) expect(Math.abs(v / mean - 1)).toBeLessThan(0.25);
  });

  test('held smoke lags no more than `lag` of the walk at any frame rate, none of it below the hips, and is drawn in 0.3 s after a stop', () => {
    const most = (f: SmokeFlight): number => Math.max(...f.left.map(Math.abs));
    for (const fps of [30, 60, 120]) {
      const f = new SmokeFlight(SMOKE[2].puffs, 0, true);
      const v = 16 / 364;
      const dt = 1000 / fps;
      let k = 0;
      for (; k < 2 * fps; k++) f.step(k * dt, k * dt * v, 0, points, 8, 32, 0.25, 0.25, 4);
      const full = most(f);
      expect(full, `${fps} a second`).toBeGreaterThan(SMOKE_RULES.lag * v * 0.9);
      expect(full, `${fps} a second`).toBeLessThanOrEqual(SMOKE_RULES.lag * v);
      for (let i = 0; i < f.puffs; i++) {
        // the soles are the last row: how high on the body it was born, 0 to 1
        const up = -f.bornY[i]! / 0.25 / H;
        if (up > SMOKE_RULES.hips[0]) continue;
        expect(Math.abs(f.left[i]!)).toBeLessThan(0.05 * full);
        // a rim round the legs, and nothing at the soles
        if (up < 0.1) expect(f.keep[i]!).toBeLessThan(0.05);
        else expect(f.wide[i]!).toBeCloseTo(SMOKE_RULES.rim[1], 1);
      }
      const x = (k - 1) * dt * v;
      for (const end = k + 0.3 * fps; k < end; k++) f.step(k * dt, x, 0, points, 8, 32, 0.25, 0.25, 4);
      expect(most(f)).toBeLessThan(full / 7);
      expect(Math.min(...f.keep)).toBeGreaterThan(0.85);
      expect(Math.max(...f.keep)).toBeLessThan(1.1);
    }
  });

  test('coming down the screen, what lags over the head gathers behind it: no two plumes at the shoulders', () => {
    const wide = (dir: number): number => {
      const f = new SmokeFlight(SMOKE[2].puffs, 0, true);
      let most = 0;
      for (let k = 0; k < 240; k++) {
        f.step(k * FRAME, 0, dir * k * PACE, points, 8, 32, 0.25, 0.25, 4);
        if (k < 60) continue;
        for (let i = 0; i < f.puffs; i++) if (f.age[i]! > 0.6 && -f.bornY[i]! / 0.25 / H > SMOKE_RULES.hips[1]) most = Math.max(most, Math.abs(f.x[i]!));
      }
      return most;
    };
    expect(wide(1)).toBeLessThan(0.75 * wide(-1));
  });

  test('going sideways, a puff keeps nearer the middle of the body than standing, so none hangs where an arm or a leg was', () => {
    const f = new SmokeFlight(SMOKE[2].puffs, 0, true);
    for (let k = 0; k < 120; k++) f.step(k * FRAME, k * PACE, 0, points, 8, 32, 0.25, 0.25, 4);
    const off = f.x.map((x, i) => Math.abs(x - f.left[i]!) - Math.abs(f.bornX[i]!) * SMOKE_RULES.close);
    // the way out and the sway are the rest
    expect(Math.max(...off)).toBeLessThan((SMOKE_RULES.out * SMOKE_RULES.close + SMOKE_RULES.sway) / 4 + 0.01);
  });

  test('held or not, the smoke of a body that stands is the same', () => {
    const [held, left] = [true, false].map((h) => new SmokeFlight(SMOKE[2].puffs, 0, h));
    for (let k = 0; k < 120; k++) for (const f of [held!, left!]) f.step(k * FRAME, 5, 7, points, 8, 32, 0.25, 0.25, 4);
    expect([held!.x, held!.y, held!.keep, held!.wide]).toEqual([left!.x, left!.y, left!.keep, left!.wide]);
    expect(Math.max(...held!.left, ...held!.down)).toBe(0);
  });

  test('starts over after a jump, and leaves no trail across the land', () => {
    const f = new SmokeFlight(24);
    f.step(0, 0, 0, points, 8, 32, 0.25, 0.25, 4);
    f.step(FRAME, SMOKE_RULES.jump * 4, 0, points, 8, 32, 0.25, 0.25, 4);
    for (const x of f.x) expect(Math.abs(x)).toBeLessThan(4);
  });

  test('is whole at night and a share of it by day', () => {
    expect(smokeHour(1)).toBe(1);
    expect(smokeHour(0)).toBe(SMOKE_RULES.day);
    expect(puffFade(0)).toBe(0);
    expect(puffFade(1)).toBe(0);
  });
});
