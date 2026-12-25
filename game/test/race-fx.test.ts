import { describe, expect, test } from 'vitest';

import { AIR_JUMP, ELF_LIGHT, ELF_OUT, ELF_STEPS, HALO, SMOKE, SmokeFlight, airHour, airOf, birthPoints, elfLightOf, elfShare, elfSkinOf, gapPoints, glowFade, glowTexel, inFront, linkTexel, puffFade, puffTexel, raceFxOf } from '../src/race-fx';
import { FLAME_LEVELS, PAINTED_LIGHTS, lampOf, lightDepth, lightNow } from '../src/light';

/** Two bones with a gap between them, 16 x 32. */
const W = 16;
const H = 32;
const body = Uint8Array.from({ length: W * H }, (_, k) => {
  const x = k % W;
  return (x >= 3 && x <= 5) || (x >= 10 && x <= 12) ? 255 : 0;
});
/** A trunk 10 px across with dark gaps between its ribs, as tall as the skeleton is drawn (41 art px), and its painted lightness. */
const TALL = 41;
const trunk = Uint8Array.from({ length: W * TALL }, (_, k) => (k % W >= 3 && k % W <= 12 ? 255 : 0));
const dark = (x: number, y: number): boolean => x >= 6 && x <= 9 && y % 4 !== 0;
const ribs = Uint8Array.from({ length: W * TALL }, (_, k) => (dark(k % W, Math.floor(k / W)) ? 20 : 140));
const TRAILS = SMOKE.trail!;
const FRAME = 1000 / 60;
/** world px a frame at the approved pace, 364 ms a tile of 16 world px */
const PACE = (16 * FRAME) / 364;

describe('the trial is off unless it is asked for', () => {
  test('by the query, nothing else', () => {
    expect([raceFxOf(''), raceFxOf('?racefx=1'), raceFxOf('?debug&racefx=2'), raceFxOf('?racefx=b'), raceFxOf('?racefx=3')]).toEqual([0, 1, 2, 'b', 0]);
    expect(ELF_LIGHT[0]).toBe(0);
    for (const race of ['core/elf', 'core/skeleton', 'core/human']) expect(airOf(race, 0)).toBeUndefined();
  });
  test('each race has its own air, the human none; the elf has hers only where it is asked for', () => {
    expect([1, 2, 'a', 'b', 'c'].map((fx) => airOf('core/skeleton', fx as 1))).toEqual(Array(5).fill(SMOKE));
    expect([1, 2, 'a', 'b', 'c'].map((fx) => airOf('core/elf', fx as 1))).toEqual([undefined, undefined, undefined, HALO, HALO]);
    expect(airOf('core/human', 'c')).toBeUndefined();
  });
});

describe('the elf light', () => {
  test('is steady: its radius and strength are the same at every flame level', () => {
    for (let l = -FLAME_LEVELS; l <= FLAME_LEVELS; l++) expect(lightNow(PAINTED_LIGHTS.elf, l)).toEqual(lightNow(PAINTED_LIGHTS.elf, 0));
  });
  test('is narrower and weaker than a torch, improved or not', () => {
    const luma = (kind: 'elf' | 'elf_grown' | 'torch', share = 1): number => {
      const c = lampOf(kind, true);
      return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) * PAINTED_LIGHTS[kind].strength * share;
    };
    for (const kind of ['elf', 'elf_grown'] as const) {
      expect(PAINTED_LIGHTS[kind].reach).toBeLessThanOrEqual(0.8 * PAINTED_LIGHTS.torch.reach);
      expect(luma(kind, ELF_LIGHT.a)).toBeLessThan(luma('torch') / 2);
    }
    expect(luma('elf_grown')).toBeGreaterThan(luma('elf'));
  });
  test('takes another strength for a still only where the trial has the light', () => {
    expect(elfLightOf('?elflight=0.45&elfgrown', 'c')).toEqual({ share: 0.45, kind: 'elf_grown' });
    expect(elfLightOf('?elflight=7', 'a')).toEqual({ share: ELF_LIGHT.a, kind: 'elf' });
    for (const fx of [0, 'b'] as const) expect(elfLightOf('?elflight=0.45', fx).share).toBe(0);
  });
  test('shines on the skin only when a still asks, and only where the trial has the light', () => {
    expect(['?elfskin=6', '?elfskin=99', ''].map((q) => elfSkinOf(q, 'a'))).toEqual([0.375, 0, 0]);
    expect(elfSkinOf('?elfskin=6', 0)).toBe(0);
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
  test('goes down in sixteenths, so a pool is not filled anew at every step she takes', () => {
    const seen = new Set(Array.from({ length: 4001 }, (_, i) => elfShare(1, (i / 4000) * ELF_OUT)));
    expect([...seen].every((v) => Number.isInteger(v * ELF_STEPS))).toBe(true);
    expect(seen.size).toBe(ELF_STEPS + 1);
  });
  test('does not come and go on one spot: once out it waits for two steps', () => {
    const edge = ELF_OUT * (1 - 1 / ELF_STEPS);
    expect(elfShare(1, edge)).toBeCloseTo(1 / ELF_STEPS, 9);
    expect(elfShare(1, edge, true)).toBe(0);
    expect(elfShare(1, ELF_OUT * (1 - 2 / ELF_STEPS), true)).toBeCloseTo(2 / ELF_STEPS, 9);
  });
});

describe('the points an air is born on', () => {
  test('at the edges: the gap between two bones among them', () => {
    const points = birthPoints(body, W, H);
    for (let i = 0; i < points.xs.length; i++) expect(body[points.ys[i]! * W + points.xs[i]!]).toBe(255);
    // halfway down, each bone's two sides and not its middle: the gap's own sides, 5 and 10, among them
    expect([...points.xs].filter((_, i) => points.ys[i] === H / 2)).toEqual([3, 5, 10, 12]);
  });
  test('in the gaps: dark pixels of the trunk only, none by its edge, none in the head or the legs', () => {
    const p = gapPoints(trunk, ribs, W, TALL);
    expect([p.top, p.soles]).toEqual([0, TALL - 1]);
    expect(p.xs.length).toBeGreaterThan(20);
    for (let i = 0; i < p.xs.length; i++) {
      expect(dark(p.xs[i]!, p.ys[i]!)).toBe(true);
      const up = (TALL - 1 - p.ys[i]!) / TALL;
      expect(up).toBeGreaterThan(0.35);
      expect(up).toBeLessThan(0.77);
    }
  });
  test('in the gaps, before the sheet is read: the inside of the trunk; and none on an empty frame', () => {
    const p = gapPoints(trunk, undefined, W, TALL);
    expect(p.xs.length).toBeGreaterThan(gapPoints(trunk, ribs, W, TALL).xs.length);
    expect(Math.min(...p.xs)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...p.xs)).toBeLessThanOrEqual(10);
    expect(gapPoints(new Uint8Array(W * TALL), undefined, W, TALL).xs.length).toBe(0);
  });
});

describe('the skeleton smoke', () => {
  const points = gapPoints(trunk, ribs, W, TALL);

  test('is as many drawings as before it came from the gaps, its trails and two puffs in three over the bones', () => {
    const f = new SmokeFlight(SMOKE);
    expect(f.count).toBeLessThanOrEqual(74);
    const front = Array.from({ length: f.count }, (_, i) => inFront(SMOKE, i));
    expect(front.slice(f.puffs).every(Boolean)).toBe(true);
    expect(front.slice(0, f.puffs).filter(Boolean).length / f.puffs).toBeCloseTo(2 / 3, 1);
  });

  for (const flip of [false, true]) {
    test(`starts in a gap inside the body in every frame of a walk${flip ? ', mirrored' : ''}`, () => {
      const f = new SmokeFlight(SMOKE);
      const s = 0.25;
      for (let k = 0; k < 600; k++) {
        f.step(k * FRAME, k * PACE, 0, points, 8, TALL, flip ? -s : s, s, 4);
        for (let i = 0; i < f.puffs; i++) expect(dark(Math.floor(f.bornX[i]! / (flip ? -s : s) + 8), Math.floor(f.bornY[i]! / s + TALL))).toBe(true);
      }
    });
  }

  /** `n` frames at `fps` with the body going (`vx`, `vy`) times the approved pace, seen after each. */
  const go = (f: SmokeFlight, n: number, vx: number, vy: number, from = { t: 0, x: 0, y: 0 }, see?: () => void, fps = 60, on = points, h = TALL): { t: number; x: number; y: number } => {
    const at = { ...from };
    const move = (16 * 1000) / fps / 364;
    for (let i = 0; i < n; i++) {
      at.t += 1000 / fps;
      at.x += vx * move;
      at.y += vy * move;
      f.step(at.t, at.x, at.y, on, 8, h, 0.25, 0.25, 4);
      see?.();
    }
    return at;
  };
  /** a drawing's height above the soles, as a share of the body's */
  const up = (f: SmokeFlight, i: number): number => -f.y[i]! / 0.25 / TALL;
  const links = (f: SmokeFlight): number[] => Array.from({ length: f.count - f.puffs }, (_, i) => f.puffs + i);

  test('sinks: a puff lies lower at the end of its life than where it was born, and is gone about the knee', () => {
    const f = new SmokeFlight(SMOKE);
    let sunk = 0;
    go(f, 300, 0, 0, undefined, () => {
      for (let i = 0; i < f.puffs; i++) {
        if (f.age[i]! > 0.95) {
          expect(f.y[i]! - f.bornY[i]!).toBeGreaterThan((SMOKE.fall / 4) * 0.8);
          sunk++;
        }
        // a side may hang the tilt lower
        if (up(f, i) * TALL <= SMOKE.low[0] * TALL - SMOKE.tilt) expect(f.shade[i]).toBe(0);
      }
    });
    expect(sunk).toBeGreaterThan(0);
  });

  test('is never a blot beside a body that stands: every puff keeps its middle within the trunk', () => {
    const f = new SmokeFlight(SMOKE);
    go(f, 360, 0, 0, undefined, () => {
      // the gaps lie 3 art px to a side of the middle at most
      for (let i = 0; i < f.puffs; i++) if (f.shade[i]! > 0) expect(Math.abs(f.x[i]! * 4)).toBeLessThan(4.5);
    });
  });

  /** the first and the last link of each trail */
  const ends = (f: SmokeFlight): [number, number][] => TRAILS.at.map((_, j) => [f.puffs + j * TRAILS.links, f.puffs + (j + 1) * TRAILS.links - 1]);

  test('keeps its trails on a body that stands, thinner, and they sink from the gaps', () => {
    const f = new SmokeFlight(SMOKE);
    go(f, 120, 0, 0, undefined, () => {
      for (const i of links(f)) expect(f.shade[i]!).toBeLessThanOrEqual(TRAILS.dark[0] * TRAILS.rest!);
      for (const [first, last] of ends(f)) {
        expect(f.shade[first]!).toBeGreaterThan(0);
        expect(f.y[last]!).toBeGreaterThan(f.y[first]!);
      }
    });
  });

  test('up and down the screen its trails end under the body, no wider apart than its trunk, a quarter lighter than sideways', () => {
    for (const vy of [1, -1]) {
      const f = new SmokeFlight(SMOKE);
      const at = go(f, 120, 0, vy);
      go(f, 120, 0, vy, at, () => {
        for (const [first, last] of ends(f)) {
          expect(Math.abs(f.x[last]! * 4), `${vy}`).toBeLessThan(5);
          expect(f.shade[first]!, `${vy}`).toBeLessThanOrEqual(TRAILS.dark[0] * TRAILS.upright);
          expect(f.shade[first]!, `${vy}`).toBeGreaterThan(TRAILS.dark[0] * 0.6);
        }
      });
    }
  });

  test('up and down the screen the puffs behind it hang between its legs as wisps of three lengths, from the pelvis and off the ground; sideways and standing they are puffs', () => {
    const wisps = (f: SmokeFlight): number[] => Array.from({ length: f.puffs }, (_, i) => i).filter((i) => f.link[i] === 1);
    for (const vy of [1, -1]) {
      const f = new SmokeFlight(SMOKE);
      const at = go(f, 120, 0, vy);
      go(f, 120, 0, vy, at, () => {
        const mine = wisps(f);
        expect(mine.every((i) => !inFront(SMOKE, i))).toBe(true);
        const seen = mine.filter((i) => f.shade[i]! > 0);
        expect(seen.length).toBe(SMOKE.legs!.wisps.length * SMOKE.legs!.links);
        for (const i of seen) {
          expect(up(f, i)).toBeLessThan(0.5);
          expect(up(f, i)).toBeGreaterThan(0.02);
          expect(Math.abs(f.x[i]! * 4)).toBeLessThan(vy > 0 ? 9 : 8);
        }
      });
    }
    expect(new Set(SMOKE.legs!.wisps.map(([, , long]) => long)).size).toBe(3);
    for (const vx of [0, 1]) {
      const f = new SmokeFlight(SMOKE);
      go(f, 120, vx, 0);
      expect(wisps(f)).toEqual([]);
    }
  });

  test('the puffs give way to the wisps and come back without a jump', () => {
    const f = new SmokeFlight(SMOKE);
    let was: { shade: number; link: number }[] | undefined;
    const calm = (): void => {
      const now = Array.from({ length: f.puffs }, (_, i) => ({ shade: f.shade[i]!, link: f.link[i]! }));
      // a drawing changes from a puff to a link only while it is all but gone
      if (was) now.forEach((d, i) => d.link !== was![i]!.link && expect(Math.min(d.shade, was![i]!.shade)).toBeLessThan(0.35));
      was = now;
    };
    let at = go(f, 60, 1, 0, undefined, calm);
    at = go(f, 60, 0, -1, at, calm);
    at = go(f, 60, 0, 0, at, calm);
    go(f, 60, 0, 1, at, calm);
  });

  test('coming down the screen its trails begin under the breastbone', () => {
    const highest = (vy: number): number => {
      const f = new SmokeFlight(SMOKE);
      go(f, 120, 0, vy);
      return Math.max(...ends(f).map(([first]) => up(f, first)));
    };
    expect(highest(1)).toBeLessThan(Math.max(...TRAILS.toward!) + 0.05);
    expect(highest(-1)).toBeGreaterThan(highest(1) + 0.05);
  });

  test('draws its trails behind a body that goes, joined to it link by link, each fainter and narrower than the last', () => {
    for (const vx of [1, -1]) {
      const f = new SmokeFlight(SMOKE);
      const at = go(f, 120, vx, 0);
      go(f, 60, vx, 0, at, () => {
        for (let j = 0; j < TRAILS.at.length; j++) {
          const own = links(f).slice(j * TRAILS.links, (j + 1) * TRAILS.links);
          // the first begins at the body's middle (a px is one art px here), the last lies past its edge, no further out than a trail is long
          expect(Math.abs(f.x[own[0]!]! * 4)).toBeLessThan(6);
          expect(-vx * f.x[own.at(-1)!]! * 4).toBeGreaterThan(5);
          expect(-vx * f.x[own.at(-1)!]! * 4).toBeLessThan(2 + (TRAILS.lag[j]! * 16 * 4) / 364);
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

  test('its trails are as long at any frame rate, come and go without a jump, and hang by the body 0.4 s after a stop', () => {
    const reach: number[] = [];
    for (const fps of [30, 60, 120]) {
      const f = new SmokeFlight(SMOKE);
      // it appears with the body, so its first frame is where the count starts
      let shade: number[] | undefined;
      const calm = (): void => {
        const now = links(f).map((i) => f.shade[i]!);
        if (shade) now.forEach((s, i) => expect(Math.abs(s - shade![i]!), `${fps} a second`).toBeLessThan(0.35 * (60 / fps)));
        shade = now;
      };
      let at = go(f, 0.5 * fps, 0, 0, undefined, calm, fps);
      at = go(f, 1.5 * fps, 1, 0, at, calm, fps);
      reach.push(Math.max(...links(f).map((i) => Math.abs(f.x[i]!))));
      go(f, 0.4 * fps, 0, 0, at, calm, fps);
      for (const i of links(f)) expect(Math.abs(f.x[i]!) * 4).toBeLessThan(6);
    }
    for (const r of reach) expect(r / reach[1]!).toBeCloseTo(1, 1);
  });

  test('the ground at the soles stays clear (4% dark at most), and no puff has its middle 1.5 art px over the head, whichever way it goes', () => {
    for (const [vx, vy] of [[0, 0], [1, 0], [0, 1], [0, -1], [0.7, 0.7]] as const) {
      const f = new SmokeFlight(SMOKE);
      let over = 0;
      go(f, 240, vx, vy, undefined, () => {
        for (let x = -14; x <= 14; x += 2) {
          let clear = 1;
          for (let i = 0; i < f.count; i++) {
            const puff = f.link[i] === 0;
            // from the drawing's middle to the spot, along its length and across it
            const dx = x / 4 - f.x[i]!;
            const dy = -f.y[i]!;
            const c = Math.cos(f.turn[i]!);
            const n = Math.sin(f.turn[i]!);
            const r = Math.hypot((dx * c + dy * n) / (f.long[i]! / 2), (dy * c - dx * n) / (f.wide[i]! / 2));
            clear *= 1 - f.shade[i]! * (puff ? SMOKE.alpha * puffTexel(r) : linkTexel(r));
          }
          expect(1 - clear, `${vx} ${vy}`).toBeLessThanOrEqual(0.04);
        }
        for (let i = 0; i < f.count; i++) if (f.shade[i]! >= 0.05) over = Math.max(over, -f.y[i]! * 4 - TALL);
      });
      expect(over, `${vx} ${vy}`).toBeLessThan(1.5);
    }
  });

  test('its trails never all reach out at once, and the longest reaches 18 art px past the back', () => {
    const f = new SmokeFlight(SMOKE);
    const ends = (): number[] => TRAILS.at.map((_, j) => Math.abs(f.x[f.puffs + (j + 1) * TRAILS.links - 1]! * 4) - 5);
    const at = go(f, 120, 1, 0);
    const seen: number[][] = [];
    go(f, 240, 1, 0, at, () => seen.push(ends()));
    const most = TRAILS.at.map((_, j) => Math.max(...seen.map((e) => e[j]!)));
    expect(Math.max(...most)).toBeLessThan(18);
    for (const e of seen) expect(e.every((v, j) => v > most[j]! * 0.95)).toBe(false);
  });

  test('starts over after a jump, and leaves no trail across the land', () => {
    const f = new SmokeFlight(SMOKE);
    const at = go(f, 60, 1, 0);
    f.step(at.t + FRAME, at.x + AIR_JUMP * 4, 0, points, 8, TALL, 0.25, 0.25, 4);
    for (let i = 0; i < f.count; i++) if (f.shade[i]! > 0) expect(Math.abs(f.x[i]!)).toBeLessThan(4);
  });

  test('is made of a soft puff, and of a link whose edge can be read', () => {
    for (const t of [puffTexel, linkTexel]) expect([t(0), t(1), t(1.4)]).toEqual([1, 0, 0]);
    expect(linkTexel(0.6)).toBe(1);
    expect(puffTexel(0.6)).toBeLessThan(0.55);
  });

  test('is whole at night and a share of it by day', () => {
    expect(airHour(SMOKE, 1)).toBe(1);
    expect(airHour(SMOKE, 0)).toBe(SMOKE.day);
    expect(airHour(HALO, 0)).toBe(0);
    expect(puffFade(0)).toBe(0);
    expect(puffFade(1)).toBe(0);
  });
});

describe('the elf halo is a light', () => {
  const points = birthPoints(body, W, H);
  /** how bright it is at (`x`, `y`) art px from her soles' middle, all of its glows together */
  const bright = (f: SmokeFlight, x: number, y: number): number => {
    let sum = 0;
    for (let i = 0; i < f.count; i++) sum += f.shade[i]! * HALO.alpha * glowTexel(Math.hypot(f.x[i]! * 4 - x, f.y[i]! * 4 - y) / (f.wide[i]! * 2));
    return sum;
  };

  test('its glows come and go so evenly that together they never change', () => {
    for (const t of [0, 0.013, 0.4, 0.77]) {
      const sum = Array.from({ length: HALO.puffs }, (_, i) => glowFade((t + i / HALO.puffs) % 1)).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(HALO.puffs / 2, 9);
    }
  });

  test('is brightest at her body and falls off evenly on both sides, standing and running, at every moment', () => {
    for (const vx of [0, 1]) {
      const f = new SmokeFlight(HALO);
      for (let k = 0; k < 600; k++) {
        f.step(k * FRAME, k * PACE * vx, 0, points, 8, H, 0.25, 0.25, 4);
        if (k < 120 || k % 7) continue;
        for (const side of [-1, 1]) {
          const out = [6, 10, 14, 18, 22].map((d) => bright(f, side * d, -H / 2));
          for (let i = 1; i < out.length; i++) expect(out[i]!, `${vx} ${side}`).toBeLessThanOrEqual(out[i - 1]!);
          expect(out[0]!).toBeGreaterThan(0.1);
          expect(out[4]!).toBeLessThan(0.02);
        }
      }
    }
  });

  test('keeps to its cost: at most 32 images, 30 art px across, 300,000 screen px', () => {
    expect(HALO.puffs).toBeLessThanOrEqual(32);
    expect(Math.max(...HALO.across)).toBeLessThanOrEqual(30);
    expect(HALO.puffs * (Math.max(...HALO.across) * 3) ** 2).toBeLessThanOrEqual(300_000);
  });
});
