import { describe, expect, test } from 'vitest';

import { ELF_LIGHT, SMOKE, SMOKE_RULES, SmokeFlight, TRAIL_RULES, birthPoints, ELF_OUT, elfShare, linkTexel, puffFade, puffTexel, raceFxOf, smokeHour } from '../src/race-fx';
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

  /** `n` frames at `fps` with the body going (`vx`, `vy`) times the approved pace, seen after each. */
  const go = (f: SmokeFlight, n: number, vx: number, vy: number, from = { t: 0, x: 0, y: 0 }, see?: () => void, fps = 60): { t: number; x: number; y: number } => {
    const at = { ...from };
    const move = (16 * 1000) / fps / 364;
    for (let i = 0; i < n; i++) {
      at.t += 1000 / fps;
      at.x += vx * move;
      at.y += vy * move;
      f.step(at.t, at.x, at.y, points, 8, 32, 0.25, 0.25, 4);
      see?.();
    }
    return at;
  };
  /** a drawing's height above the soles, as a share of the body's */
  const up = (f: SmokeFlight, i: number): number => -f.y[i]! / 0.25 / H;
  const links = (f: SmokeFlight): number[] => Array.from({ length: f.count - f.puffs }, (_, i) => f.puffs + i);

  test('sinks: a puff lies lower at the end of its life than where it was born, and is gone about the knee', () => {
    const f = new SmokeFlight(SMOKE[2].puffs);
    let sunk = 0;
    go(f, 300, 0, 0, undefined, () => {
      for (let i = 0; i < f.puffs; i++) {
        if (f.age[i]! > 0.95) {
          expect(f.y[i]! - f.bornY[i]!).toBeGreaterThan((SMOKE_RULES.fall / 4) * 0.8);
          sunk++;
        }
        if (up(f, i) <= SMOKE_RULES.knee[0]) expect(f.shade[i]).toBe(0);
      }
    });
    expect(sunk).toBeGreaterThan(0);
  });

  test('stands about as thick on one side of the body as on the other, at every moment', () => {
    const f = new SmokeFlight(SMOKE[2].puffs);
    const at = go(f, 60, 0, 0);
    go(f, 300, 0, 0, at, () => {
      let left = 0;
      let all = 0;
      for (let i = 0; i < f.puffs; i++) {
        if (i % SMOKE_RULES.front === 0) continue;
        all += f.shade[i]!;
        if (f.x[i]! < 0) left += f.shade[i]!;
      }
      expect(left / all).toBeGreaterThan(0.3);
      expect(left / all).toBeLessThan(0.7);
    });
  });

  test('has no trail on a body that stands', () => {
    const f = new SmokeFlight(SMOKE[2].puffs);
    go(f, 120, 0, 0, undefined, () => {
      for (const i of links(f)) expect(f.shade[i]).toBe(0);
    });
  });

  test('draws its trails behind a body that goes, joined to it link by link, each fainter and narrower than the last', () => {
    for (const vx of [1, -1]) {
      const f = new SmokeFlight(SMOKE[2].puffs);
      const at = go(f, 120, vx, 0);
      go(f, 60, vx, 0, at, () => {
        for (let j = 0; j < TRAIL_RULES.at.length; j++) {
          const own = links(f).slice(j * TRAIL_RULES.links, (j + 1) * TRAIL_RULES.links);
          // the first lies on the body (its bones' ends are 5 px off its middle, a px being one art px here), the last behind it, no further out than a trail is long
          expect(Math.abs(f.x[own[0]!]! * 4)).toBeLessThan(6);
          expect(-vx * f.x[own.at(-1)!]! * 4).toBeGreaterThan(9);
          expect(-vx * f.x[own.at(-1)!]! * 4).toBeLessThan(5 + (TRAIL_RULES.lag * 16 * 4) / 364);
          own.slice(1).forEach((i, k) => {
            const before = own[k]!;
            expect(Math.hypot(f.x[i]! - f.x[before]!, f.y[i]! - f.y[before]!)).toBeLessThan((f.long[i]! + f.long[before]!) / 2);
            expect(f.wide[i]!).toBeLessThan(f.wide[before]!);
            expect(f.shade[i]!).toBeLessThan(f.shade[before]!);
          });
        }
      });
    }
  });

  test('its trails are as long at any frame rate, come and go without a jump, and are gone 0.4 s after a stop', () => {
    const reach: number[] = [];
    for (const fps of [30, 60, 120]) {
      const f = new SmokeFlight(SMOKE[2].puffs);
      let shade = links(f).map(() => 0);
      const calm = (): void => {
        const now = links(f).map((i) => f.shade[i]!);
        now.forEach((s, i) => expect(Math.abs(s - shade[i]!), `${fps} a second`).toBeLessThan(0.35 * (60 / fps)));
        shade = now;
      };
      let at = go(f, 0.5 * fps, 0, 0, undefined, calm, fps);
      at = go(f, 1.5 * fps, 1, 0, at, calm, fps);
      reach.push(Math.max(...links(f).map((i) => Math.abs(f.x[i]!))));
      go(f, 0.4 * fps, 0, 0, at, calm, fps);
      for (const i of links(f)) expect(f.shade[i]!).toBeLessThan(0.1);
    }
    for (const r of reach) expect(r / reach[1]!).toBeCloseTo(1, 1);
  });

  test('nothing dark lies at or under the soles, and nothing stands up over the head, whichever way it goes', () => {
    for (const [vx, vy] of [[0, 0], [1, 0], [0, 1], [0, -1], [0.7, 0.7]] as const) {
      const f = new SmokeFlight(SMOKE[2].puffs);
      go(f, 240, vx, vy, undefined, () => {
        for (let i = 0; i < f.count; i++) {
          if (f.shade[i]! < 0.05) continue;
          const half = (f.long[i]! * Math.abs(Math.sin(f.turn[i]!)) + f.wide[i]! * Math.abs(Math.cos(f.turn[i]!))) / 2;
          expect(-(f.y[i]! + half) * 4, `${vx} ${vy}`).toBeGreaterThan(0);
          expect(up(f, i), `${vx} ${vy}`).toBeLessThan(1.05);
        }
      });
    }
  });

  test('starts over after a jump, and leaves no trail across the land', () => {
    const f = new SmokeFlight(24);
    const at = go(f, 60, 1, 0);
    f.step(at.t + FRAME, at.x + SMOKE_RULES.jump * 4, 0, points, 8, 32, 0.25, 0.25, 4);
    for (let i = 0; i < f.count; i++) if (f.shade[i]! > 0) expect(Math.abs(f.x[i]!)).toBeLessThan(4);
  });

  test('is made of a soft puff, and of a link whose edge can be read', () => {
    for (const t of [puffTexel, linkTexel]) expect([t(0), t(1), t(1.4)]).toEqual([1, 0, 0]);
    expect(linkTexel(0.6)).toBe(1);
    expect(puffTexel(0.6)).toBeLessThan(0.55);
  });

  test('is whole at night and a share of it by day', () => {
    expect(smokeHour(1)).toBe(1);
    expect(smokeHour(0)).toBe(SMOKE_RULES.day);
    expect(puffFade(0)).toBe(0);
    expect(puffFade(1)).toBe(0);
  });
});
