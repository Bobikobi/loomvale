import { describe, expect, test } from 'vitest';

import { KIT_ART_PX, phoneCameraZoom } from '../src/contact.js';
import { MAX_SCALE, reduceArea } from '../src/frame-reduce-math.js';
import { DRAW_STEP, D_FROM_RATIO, FrameLoad, LOAD_GAIN, LOAD_SETTLE, LOAD_SLACK, LOAD_WINDOW, STRAIGHT_FROM, deviceSize, drawingSize, figureSmoothWanted, frameRule, kitSmoothWanted } from '../src/view.js';

/** art pixels per world unit on a painted land (painted.ts ART) */
const ART = 4;

/** What a screen gets: its canvas, the painted camera's own device pixels per art pixel (the players' `zoom=auto`), the rule, the drawing and the world area in art pixels. */
function screen(cssW: number, cssH: number, dpr: number) {
  const canvas = deviceSize(cssW, cssH, dpr);
  const p = phoneCameraZoom(ART, cssH, canvas.w / cssW) / ART;
  const rule = frameRule(p, canvas.w / cssW);
  const drawing = drawingSize(canvas.w, canvas.h, rule);
  return { canvas, p, branch: rule.branch, draw: rule.draw, drawing: [drawing.w, drawing.h], world: [drawing.w / rule.draw, drawing.h / rule.draw], before: [canvas.w / p, canvas.h / p] };
}

describe('the frame per screen (the owner\'s picks of 06.12: B on 2K screens 11:12, S on 1080 13:41, D kept for the phone)', () => {
  test.each([
    // name, CSS size, device ratio, p, branch, drawn at, drawing, world area in art px
    ['1080: straight at its own 3, the kit nearest (S)', 1920, 1080, 1, 3, 'B', 3, [1920, 1080], [640, 360]],
    ['1440', 2560, 1440, 1, 4, 'B', 4, [2560, 1440], [640, 360]],
    ['2160: straight at its own 6 (the cost gate)', 3840, 2160, 1, 6, 'B', 6, [3840, 2160], [640, 360]],
    ['phone 844 x 390 at 3', 844, 390, 3, 3, 'D', 4, [3376, 1560], [844, 390]],
    ['laptop at 125 %: 1536 x 864 at 1.25', 1536, 864, 1.25, 3, 'B', 3, [1920, 1080], [640, 360]],
    ['laptop at 150 %: 1280 x 720 at 1.5', 1280, 720, 1.5, 3, 'B', 3, [1920, 1080], [640, 360]],
    ['high-density laptop 1440 x 900 at 2', 1440, 900, 2, 6, 'B', 6, [2880, 1800], [480, 300]],
  ] as const)('%s: art pixel %i device px, %s drawn at %i, drawing %j, world %j', (_name, w, h, dpr, p, branch, draw, drawing, world) => {
    const s = screen(w, h, dpr);
    expect(s.p).toBe(p);
    expect(s.branch).toBe(branch);
    expect(s.draw).toBe(draw);
    expect(s.drawing).toEqual(drawing);
    expect(s.world).toEqual(world);
  });
  test('no screen loses world: the area drawn is the area the camera showed before the rule, on every screen from a small window to 4K', () => {
    for (const dpr of [1, 1.25, 1.5, 2, 2.625, 3]) {
      for (let cssH = 300; cssH <= 2200; cssH += 37) {
        const s = screen(Math.round(cssH * 1.7), cssH, dpr);
        expect(Math.abs(s.world[0]! - s.before[0]!), `${cssH} at ${dpr}`).toBeLessThan(1);
        expect(Math.abs(s.world[1]! - s.before[1]!), `${cssH} at ${dpr}`).toBeLessThan(1);
      }
    }
  });
  test('on a screen of D_FROM_RATIO and up, below STRAIGHT_FROM, the kit sheet pixel is a whole block wherever the frame is drawn: 3 device px at the step of 4', () => {
    for (let p = 1; p <= 12; p++) {
      const r = frameRule(p, D_FROM_RATIO);
      if (p >= STRAIGHT_FROM && p % DRAW_STEP !== 0) {
        expect(r, `p ${p}`).toEqual({ branch: 'B', draw: p, scale: 1 });
        continue;
      }
      expect(r.draw % DRAW_STEP, `p ${p}`).toBe(0);
      expect(Number.isInteger(r.draw * KIT_ART_PX), `p ${p}`).toBe(true);
      expect(r.branch, `p ${p}`).toBe(p % DRAW_STEP === 0 ? 'B' : 'D');
      expect(r.scale, `p ${p}`).toBeLessThanOrEqual(MAX_SCALE);
    }
  });
  test('below D_FROM_RATIO a screen is never drawn larger: straight at its own p (S), and B on the step', () => {
    for (const ratio of [1, 1.25, 1.5, 1.75]) for (let p = 1; p <= 12; p++) expect(frameRule(p, ratio), `p ${p} at ${ratio}`).toEqual({ branch: 'B', draw: p, scale: 1 });
  });
  test('a camera a measure sets by hand (no p) is drawn as it always was', () => {
    expect(frameRule(0, 3)).toEqual({ branch: 'B', draw: 0, scale: 1 });
  });
});

describe('the area reduction', () => {
  test('every source pixel is weighed by the share of the canvas pixel it covers: 4 to 3 keeps a one-pixel line as a 3/4 line, drops no row', () => {
    // 4 x 4 grey, one white row: reduced to 3 x 3 the white row shows in the rows it touched, weighed by its cover
    const src = new Uint8Array(4 * 4 * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) src.set(y === 1 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * 4 + x) * 4);
    const out = reduceArea(src, 4, 4, 3, 3);
    const row = (y: number) => out[(y * 3 + 1) * 4]!;
    // row 0 covers source 0..4/3: a third of the white row; row 1 covers 4/3..8/3: two thirds of it
    expect(row(0)).toBe(Math.round(255 / 4));
    expect(row(1)).toBe(Math.round(255 / 2));
    expect(row(2)).toBe(0);
    // the white's total weight is kept: three canvas pixels share what one row of four had
    expect((row(0) + row(1) + row(2)) / 255).toBeCloseTo(3 / 4, 1);
  });
  test('a flat field stays flat and the scale 1 is the identity', () => {
    const src = new Uint8Array(8 * 8 * 4).fill(200);
    expect([...reduceArea(src, 8, 8, 6, 6)].every((v) => v === 200)).toBe(true);
    const any = Uint8Array.from({ length: 5 * 3 * 4 }, (_, i) => (i * 37) % 256);
    expect([...reduceArea(any, 5, 3, 5, 3)]).toEqual([...any]);
  });
});

describe('the load fallback (manager 06.12: a cap for load only, never by device)', () => {
  const budget = 1000 / 60;
  const feed = (load: FrameLoad, ms: number, n: number) => {
    const steps: [number, string][] = [];
    for (let i = 0; i < n; i++) {
      const s = load.push(ms, budget);
      if (s) steps.push([i, s]);
    }
    return steps;
  };
  test('a full window whose median keeps the budget (with its slack) never trips, however slow a few frames are', () => {
    const load = new FrameLoad();
    for (let i = 0; i < LOAD_WINDOW * 5; i++) expect(load.push(i % 3 === 0 ? 50 : budget, budget)).toBeUndefined();
    expect(load.state).toBe('watch');
  });
  test('the median past the budget tries the straight frame once, on the frame it passes', () => {
    const load = new FrameLoad();
    expect(feed(load, budget * LOAD_SLACK + 1, LOAD_WINDOW)).toEqual([[LOAD_WINDOW - 1, 'try']]);
    expect(load.state).toBe('trial');
    expect(load.dMedian).toBeCloseTo(budget * LOAD_SLACK + 1, 6);
  });
  test('the straight frame is kept when its median is faster by the gain, after the settle frames and one window', () => {
    const load = new FrameLoad();
    feed(load, 40, LOAD_WINDOW);
    expect(feed(load, 40 / LOAD_GAIN - 0.1, LOAD_SETTLE + LOAD_WINDOW + 50)).toEqual([[LOAD_SETTLE + LOAD_WINDOW - 1, 'stay']]);
    expect(load.state).toBe('straight');
  });
  test('a machine that misses the budget straight too goes back to D, and the fallback stops watching', () => {
    const load = new FrameLoad();
    feed(load, 24, LOAD_WINDOW);
    expect(feed(load, 23, LOAD_SETTLE + LOAD_WINDOW)).toEqual([[LOAD_SETTLE + LOAD_WINDOW - 1, 'back']]);
    expect(load.state).toBe('kept');
    expect(feed(load, 100, LOAD_WINDOW * 3)).toEqual([]);
  });
  test('nothing is judged before the window is full, and a frame time or budget that is not a number counts for nothing', () => {
    const load = new FrameLoad();
    for (let i = 0; i < LOAD_WINDOW - 1; i++) expect(load.push(100, budget)).toBeUndefined();
    expect(load.push(NaN, budget)).toBeUndefined();
    expect(load.push(100, 0)).toBeUndefined();
    expect(load.push(100, budget)).toBe('try');
  });
  test('a window that turns slow trips only once half of it is slow', () => {
    const load = new FrameLoad();
    feed(load, budget, LOAD_WINDOW);
    expect(feed(load, 40, LOAD_WINDOW)[0]).toEqual([LOAD_WINDOW / 2 - 1, 'try']);
  });
});

describe('the kit smoothed at its seams (option F, 06.12; only when asked, the owner chose S)', () => {
  const straight = (p: number) => ({ branch: 'B' as const, draw: p, scale: 1 });
  test('asked: only where the sheet pixel is uneven, and since the kit is one to one (07.12) no straight frame has one', () => {
    expect(kitSmoothWanted(straight(3), true)).toBe(false);
    expect(kitSmoothWanted(frameRule(6, 1), true)).toBe(false);
    expect(kitSmoothWanted(frameRule(3, 3), true)).toBe(false);
    expect(kitSmoothWanted(frameRule(4, 1), true)).toBe(false);
    expect(kitSmoothWanted(frameRule(8, 1), true)).toBe(false);
    expect(kitSmoothWanted(frameRule(0, 1), true)).toBe(false);
  });
  test('not asked (the default): the kit stays nearest everywhere', () => {
    for (let p = 1; p <= 12; p++) expect(kitSmoothWanted(straight(p), false)).toBe(false);
  });
});

describe('the figures sampled smooth at the screen\'s pixels (the owner, 16.12 12:4x, "3": full resolution)', () => {
  test('on by default wherever the frame is drawn straight at a painted camera: any p, including the 1080 laptop at x3', () => {
    for (const p of [1, 2, 3, 3.5, 6, 7, 12]) expect(figureSmoothWanted({ branch: 'B', draw: p, scale: 1 }), `p ${p}`).toBe(true);
    expect(figureSmoothWanted(frameRule(3, 1))).toBe(true);
  });
  test('not under D (its area reduction smooths the drawing already), and not where there is no painted camera', () => {
    expect(figureSmoothWanted(frameRule(3, 3))).toBe(false);
    expect(figureSmoothWanted(frameRule(0, 1))).toBe(false);
  });
});
