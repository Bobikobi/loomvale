import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import emittersFile from '../painted/valley-v1.emitters.json';
import openingsFile from '../painted/valley-v1.openings.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import { lampHeads, parseEmitters } from '../src/painted-emitters';
import { parsePieces } from '../src/painted-pieces';
import { parseOpenings, shinePanes } from '../src/painted-openings';
import { PLACED, PLACED_HOUSES } from './valley-lamps';
import { OVERCAST, sunStrength } from '../src/painted-sun';
import { STAND_CAP, stoneOf, ironEdge, STAND_ALPHA, STAND_TOP, standShape, sunAcross, underStand, BAND_ADD, FLECK, HEADROOM_TOP, SWEEP, bandShape, bandTexels, fleckAt, leafSpots, sweepAt, phaseOf, peakOffset, viewStep, aheadStep, lampGlintGain, streakShape, FIGURE_WIDTH, WATERLINE_FLOOR, wetGains, PEAK_ADD, afternoonLift, PEAK_LSTAR, classGain, faceGain, glassShape, glintAlpha, glintColour, glintLift, metalShape, piecesOf, shapeOf, sideOf, wetShape, type ShineData, type ShineObject } from '../src/painted-shine-core';
import { poolAt } from '../src/light';

const NOON = { elev: 0.88, sun: [0.9, 0.85, 0.75] };
const LATE = { elev: 0.54, sun: [1.1, 0.8, 0.5] };
const SET = { elev: 0.18, sun: [1.45, 0.81, 0.4] };
const NIGHT = { elev: 0.0, sun: [0.013, 0.009, 0.005] };

const lab = (v: number): number => {
  const y = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
};

describe('the classes: the owner\'s L* peaks', () => {
  test('a peak add moves no source value by more than its class\'s L* (checked over the whole range of a grey channel)', () => {
    for (const cls of ['glass', 'metal', 'wet'] as const) {
      let worst = 0;
      for (let i = 0; i <= 1000; i++) worst = Math.max(worst, lab(Math.min(1, i / 1000 + PEAK_ADD[cls])) - lab(i / 1000));
      expect(worst).toBeLessThanOrEqual(PEAK_LSTAR[cls]);
      expect(worst).toBeGreaterThan(PEAK_LSTAR[cls] * 0.8);
    }
  });
  test('glass over metal over wet stone', () => {
    expect(PEAK_ADD.glass).toBeGreaterThan(PEAK_ADD.metal);
    expect(PEAK_ADD.metal).toBeGreaterThan(PEAK_ADD.wet);
  });
});

describe('the hour: glass and metal are strongest at the high sun, wet stone as the water is, low', () => {
  test('glass: noon is the most, sunset less, night none', () => {
    expect(faceGain(NOON.elev, NOON.sun)).toBeGreaterThan(faceGain(LATE.elev, LATE.sun));
    expect(faceGain(LATE.elev, LATE.sun)).toBeGreaterThan(faceGain(SET.elev, SET.sun));
    expect(faceGain(SET.elev, SET.sun)).toBeGreaterThan(0.2);
    expect(faceGain(NIGHT.elev, NIGHT.sun)).toBe(0);
    expect(faceGain(NOON.elev, NOON.sun)).toBeLessThanOrEqual(1);
  });
  test('glass and metal keep at least 0.85 of noon at 17:00 and noon is still the strongest', () => {
    for (const k of [LATE, SET]) expect(faceGain(k.elev, k.sun)).toBeLessThanOrEqual(faceGain(NOON.elev, NOON.sun));
    expect(faceGain(LATE.elev, LATE.sun)).toBeGreaterThanOrEqual(0.85 * faceGain(NOON.elev, NOON.sun));
  });
  test('the afternoon\'s make-up lifts 17:00 and leaves noon and the low sun alone', () => {
    expect(afternoonLift(0.88)).toBe(1);
    expect(afternoonLift(0.54)).toBeCloseTo(1.4, 9);
    expect(afternoonLift(0.3579)).toBeLessThan(1.1);
    expect(afternoonLift(0)).toBe(1);
  });
  test('a warm sun lifts the alpha so its glint steps the same lightness', () => {
    expect(glintLift([1, 1, 1])).toBeCloseTo(1, 9);
    expect(glintLift(glintColour([1.45, 0.81, 0.4]))).toBeGreaterThan(1.1);
  });
  test('wet stone: the waterline keeps 0.6 of the cap at noon, the top rim follows the low-sun rule, none at night', () => {
    const noon = wetGains(NOON.elev, NOON.sun);
    expect(noon.line).toBeCloseTo(WATERLINE_FLOOR, 6);
    expect(noon.top).toBeLessThan(0.75);
    const set = wetGains(SET.elev, SET.sun);
    expect(set.top).toBeCloseTo(1, 6);
    expect(set.line).toBeGreaterThan(noon.line);
    expect(wetGains(NIGHT.elev, NIGHT.sun)).toEqual({ line: 0, top: 0 });
  });
  test('wet stone: the low sun gives more than noon; none at night', () => {
    expect(classGain('wet', SET.elev, SET.sun)).toBeGreaterThan(classGain('wet', NOON.elev, NOON.sun));
    expect(classGain('wet', NIGHT.elev, NIGHT.sun)).toBe(0);
  });
});

describe('the sun strength: overcast and cloud take the shine as they take the shadow', () => {
  test('under an overcast sky the glass shines at the floor of its clear value; under a whole cloud as well', () => {
    const clear = glintAlpha('glass', NOON.elev, NOON.sun, sunStrength(1, 0));
    expect(glintAlpha('glass', NOON.elev, NOON.sun, sunStrength(OVERCAST, 0))).toBeCloseTo(clear * OVERCAST, 6);
    expect(glintAlpha('glass', NOON.elev, NOON.sun, sunStrength(1, 1))).toBeCloseTo(clear * OVERCAST, 6);
    expect(glintAlpha('glass', NOON.elev, NOON.sun, sunStrength(1, 0.5))).toBeLessThan(clear);
  });
  test('the colour is the sun\'s mean and a quarter of its colour, the largest channel 1', () => {
    const c = glintColour([1.45, 0.81, 0.4]);
    expect(Math.max(...c)).toBeCloseTo(1, 9);
    expect(c[0]).toBeGreaterThan(c[2]);
    expect(c[0] - c[2]).toBeLessThan(1.45 - 0.4);
  });
});

describe('the shapes: a readable highlight on each piece, built from its own texels', () => {
  const rgba = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]): Uint8Array => {
    const px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(f(x, y), (y * w + x) * 4);
    return px;
  };
  // a window: a brown frame round a dark pane
  const win = rgba(12, 11, (x, y) => (x < 3 || x > 8 || y < 3 || y > 7 ? [150, 100, 40, 255] : [20, 22, 40, 255]));
  test('glass: a full-strength hot spot of at least 2 x 2 texels in the pane, a rim on the sun side, a faint sheen; the frame takes none', () => {
    for (const side of [-1, 0, 1] as const) {
      const m = glassShape(win, 12, 11, side);
      const full = [...m].filter((v) => v === 255).length;
      expect(full).toBeGreaterThanOrEqual(4);
      expect(full).toBeLessThanOrEqual(9);
      for (let y = 0; y < 11; y++) for (let x = 0; x < 12; x++) if (x < 3 || x > 8 || y < 3 || y > 7) expect(m[y * 12 + x]).toBe(0);
      expect([...m].some((v) => v > 0 && v < 255)).toBe(true);
    }
  });
  test('glass: the spot slides to the sun\'s side and the rim lies on it', () => {
    const cx = (m: Uint8Array): number => {
      let s = 0, n = 0;
      m.forEach((v, i) => { if (v === 255) { s += i % 12; n++; } });
      return s / n;
    };
    expect(cx(glassShape(win, 12, 11, -1))).toBeLessThan(cx(glassShape(win, 12, 11, 0)));
    expect(cx(glassShape(win, 12, 11, 0))).toBeLessThan(cx(glassShape(win, 12, 11, 1)));
    expect(glassShape(win, 12, 11, -1)[5 * 12 + 3]).toBeGreaterThanOrEqual(170);
    expect(glassShape(win, 12, 11, 1)[5 * 12 + 8]).toBeGreaterThanOrEqual(170);
  });
  test('metal: a one-texel line on the sun-facing edge of every row of a post, past its outline; none on a dark texel, none on the skipped glass', () => {
    const post = rgba(6, 8, (x) => (x === 0 || x === 5 ? [10, 10, 20, 255] : x === 1 ? [160, 150, 130, 255] : [100, 95, 85, 255]));
    const left = metalShape(post, 6, 8, -1);
    for (let y = 0; y < 8; y++) {
      expect(left[y * 6 + 1]).toBe(255);
      // a part 4 texels wide inside its outline takes a two-texel line
      expect([...left.slice(y * 6, y * 6 + 6)].filter((v) => v > 0).length).toBe(2);
    }
    const right = metalShape(post, 6, 8, 1);
    for (let y = 0; y < 8; y++) expect([...right.slice(y * 6, y * 6 + 6)].filter((v) => v > 0).length).toBe(2);
    // a thin part (outline, one texel, outline) takes one texel
    const thin = rgba(3, 4, (x) => (x === 1 ? [150, 140, 120, 255] : [10, 10, 20, 255]));
    const t = metalShape(thin, 3, 4, -1);
    for (let y = 0; y < 4; y++) expect([...t.slice(y * 3, y * 3 + 3)].filter((v) => v > 0).length).toBe(1);
    const dark = rgba(6, 8, () => [10, 10, 12, 255]);
    expect(metalShape(dark, 6, 8, -1).every((v) => v === 0)).toBe(true);
    expect(metalShape(post, 6, 8, -1, () => true).every((v) => v === 0)).toBe(true);
  });
  test('wet stone: a rim along the top edge and a line at the waterline', () => {
    const rock = rgba(14, 10, (x, y) => (y === 0 || y === 9 ? [10, 10, 20, 255] : [170 - y * 4, 160 - y * 4, 120, 255]));
    const m = wetShape(rock, 14, 10, 0);
    expect(wetShape(rock, 14, 10, 0, 0.5)[1 * 14 + 7]).toBeLessThan(m[1 * 14 + 7]!);
    const rows = new Set<number>();
    m.forEach((v, i) => { if (v) rows.add(Math.floor(i / 14)); });
    expect(rows.has(1)).toBe(true);
    expect(rows.has(7) || rows.has(8)).toBe(true);
    expect(m[1 * 14 + 7]).toBeGreaterThan(m[1 * 14 + 0]!);
  });
  test('a texel with no headroom takes no glint; one with room takes at most its room', () => {
    const w = 4;
    const px = new Uint8Array(w * 4 * 4);
    for (let i = 0; i < w * 4; i++) px.set(i < 8 ? [250, 245, 240, 255] : [40, 42, 60, 255], i * 4);
    const m = shapeOf('glass', px, w, 4, 0);
    for (let i = 0; i < 8; i++) expect(m[i]).toBe(0);
    expect(Math.max(...m)).toBeGreaterThan(0);
  });
  test('the sun\'s side of the table\'s shear', () => {
    expect(sideOf(-1.37)).toBe(-1);
    expect(sideOf(0.22)).toBe(0);
    expect(sideOf(1.41)).toBe(1);
  });
});

describe('what shines on the valley: the four classes only', () => {
  const o = (i: number, kind: string, x0: number, y0: number, w: number, h: number, river = false): ShineObject => ({ i, kind, x0, y0, w, h, river });
  test('windows are glass of the house that holds them, lamps glass and metal of their post, river rocks and the well wet stone; the rest none', () => {
    const objects = [o(0, 'house', 800, 20, 40, 40), o(1, 'rock', 770, 110, 23, 59), o(2, 'rock', 300, 300, 30, 20, true), o(3, 'well', 400, 400, 20, 20), o(4, 'rock', 500, 500, 20, 20), o(5, 'oak', 600, 20, 60, 90), o(6, 'stall', 770, 110, 90, 90), o(7, 'snag', 700, 700, 10, 30, true)];
    const d: ShineData = { windows: [[806, 30, 12, 11]], lamps: [[779, 135, 170]] };
    const p = piecesOf(objects, d);
    expect(p.filter((q) => q.cls === 'glass').map((q) => q.obj).sort()).toEqual([0, 1]);
    expect(p.filter((q) => q.cls === 'metal').map((q) => q.obj)).toEqual([1]);
    expect(p.filter((q) => q.cls === 'wet').map((q) => q.obj).sort()).toEqual([2, 3]);
    for (const q of p) expect([4, 5, 6, 7]).not.toContain(q.obj);
    // the window's rectangle is in its house's own frame, inside it
    const win = p.find((q) => q.obj === 0)!;
    expect(win.rect).toEqual({ x: 6, y: 10, w: 12, h: 11 });
    for (const q of p) {
      const ob = objects[q.obj]!;
      expect(q.rect.x).toBeGreaterThanOrEqual(0);
      expect(q.rect.x + q.rect.w).toBeLessThanOrEqual(ob.w);
      expect(q.rect.y + q.rect.h).toBeLessThanOrEqual(ob.h);
    }
  });
});

describe('a well is wet at its stone, not at its wood (public #1660)', () => {
  // the picked colours of the two wells of the valley: roof boards, a post, the bucket, grass; and their stone in the light and in the shade
  const WOOD = [[196, 121, 58], [150, 88, 47], [214, 138, 60], [120, 112, 26]];
  const STONE = [[222, 190, 166], [150, 126, 116], [92, 76, 84]];
  const texels = (rows: number[][]): number[] => rows.flatMap(([r, g, b]) => [r!, g!, b!, 255]);
  test('its wood and the grass at its foot are taken out, its stone stays, and the picture it was given is not changed', () => {
    const given = texels([...WOOD, ...STONE]);
    const got = stoneOf(given, 7, 1);
    expect([...WOOD, ...STONE].map((_, i) => got[i * 4 + 3])).toEqual([0, 0, 0, 0, 255, 255, 255]);
    expect(given.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
  });
  test('a roof over a ring takes no gloss and no lit rim; the ring under it does', () => {
    const [w, h] = [6, 20];
    const px = stoneOf(Array.from({ length: h }, (_, y) => Array.from({ length: w }, () => [...(y < 10 ? WOOD[0]! : STONE[1]!), 255])).flat(2), w, h);
    const lit = (m: ArrayLike<number>, y0: number, y1: number): number => Array.from(m).filter((v, i) => v && i >= y0 * w && i < y1 * w).length;
    const t = bandTexels('wet', px, w, h);
    for (const m of [t, wetShape(px, w, h, -1), standShape('wet', w, h, t, 0.5, px)]) expect([lit(m, 0, 10), lit(m, 10, h) > 0]).toEqual([0, true]);
  });
  test('a grey board of the roof with wood between it and the ring is no stone', () => {
    const rows = [STONE[0]!, STONE[0]!, WOOD[1]!, STONE[1]!, STONE[1]!, STONE[2]!];
    expect(Array.from(stoneOf(texels(rows), 1, 6)).filter((_, i) => i % 4 === 3)).toEqual([0, 0, 0, 255, 255, 255]);
  });
  test('no piece of the valley of wood or leaves is wet stone: river rocks and the wells only', () => {
    const scene = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as { objects: ShineObject[] };
    const wet = piecesOf(scene.objects, undefined);
    expect(wet.length).toBeGreaterThan(10);
    for (const q of wet) {
      const ob = scene.objects[q.obj]!;
      expect(ob.kind === 'well' ? q.stone : ob.kind === 'rock' && ob.river && !q.stone, `piece ${ob.i}, ${ob.kind}`).toBe(true);
    }
  });
  test('only a well is read that way: a river rock is wet all over', () => {
    const p = piecesOf([{ i: 0, kind: 'well', x0: 0, y0: 0, w: 9, h: 9, river: false }, { i: 1, kind: 'rock', x0: 20, y0: 0, w: 9, h: 9, river: true }], undefined);
    expect(p.map((q) => q.stone)).toEqual([true, undefined]);
  });
});

describe('the sheen that moves', () => {
  const flat = (w: number, h: number, v: number): Uint8Array => {
    const px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) px.set([v, v, v, 255], i * 4);
    return px;
  };
  test('a piece is mid-sweep for its duty of the time and no more', () => {
    let lit = 0;
    expect(SWEEP.seconds).toBe(15);
    for (let k = 0; k < SWEEP.seconds * 1000; k++) if (sweepAt(k / 1000 / SWEEP.seconds) >= 0) lit++;
    expect(lit / (SWEEP.seconds * 1000)).toBeCloseTo(SWEEP.duty, 2);
    expect(SWEEP.duty).toBeLessThanOrEqual(0.35);
  });
  test('walking at 364 ms a tile a sweep lasts 0.3 to 0.6 s', () => {
    const perSecond = 16 / 0.364 / SWEEP.span;
    expect(SWEEP.duty / perSecond).toBeGreaterThan(0.3);
    expect(SWEEP.duty / perSecond).toBeLessThan(0.6);
  });
  const valley = { windows: shinePanes(parseOpenings(openingsFile, 'valley-v1'), parsePieces(piecesFile, 'valley-v1'), PLACED_HOUSES), lamps: lampHeads(parseEmitters(emittersFile, 'valley-v1'), parsePieces(piecesFile, 'valley-v1'), PLACED) };
  /** every window and lantern of the valley as [its column, its row] in world px (the painted land lies one tile in, 4 art px to a world px), in `piecesOf`'s key order */
  const spots: [number, number][] = [...valley.windows.map(([x, y, w, h]): [number, number] => [16 + (x + w / 2) / 4, 16 + (y + h / 2) / 4]), ...valley.lamps.map(([x, y]): [number, number] => [16 + x / 4, 16 + y / 4])];
  test('the sheen peaks beside the figure, never behind it: 1.5 to 4 figure widths before the piece or past it, and a walk out and back returns it', () => {
    for (const [key, [x]] of spots.entries()) {
      const off = peakOffset(key);
      expect(Math.abs(off)).toBeGreaterThanOrEqual(1.5 * FIGURE_WIDTH);
      expect(Math.abs(off)).toBeLessThanOrEqual(4 * FIGURE_WIDTH);
      expect(Math.sign(off)).toBe(key % 2 ? 1 : -1);
      expect(sweepAt(phaseOf(x + off, x, off))).toBeCloseTo(0.5, 5);
      expect(sweepAt(phaseOf(x + off - 3, x, off))).toBeCloseTo(0.375, 5);
      // at the figure's own column the band is not at its middle
      expect(sweepAt(phaseOf(x, x, off))).not.toBeCloseTo(0.5, 1);
    }
  });
  test('two windows or lanterns in one frame never peak together unless they stand in one column', () => {
    const together: string[] = [];
    for (const [a, [ax, ay]] of spots.entries())
      for (const [b, [bx, by]] of spots.entries()) {
        // one frame is 160 x 90 world px, a piece half out of it counted; the sheen's columns come round every span
        if (b <= a || Math.abs(ax - bx) >= 176 || Math.abs(ay - by) >= 90 || Math.abs(ax - bx) <= 2) continue;
        const gap = Math.abs((((ax + peakOffset(a) - bx - peakOffset(b)) % SWEEP.span) + SWEEP.span * 1.5) % SWEEP.span - SWEEP.span / 2);
        if (gap <= 2) together.push(`${a}+${b}: ${gap.toFixed(1)}`);
      }
    expect(together).toEqual([]);
  });
  test('the clock runs only while the view rests: walking carries no rest, a jump carries nothing over', () => {
    const view = { x: Number.NaN, seconds: 0 };
    expect(viewStep(view, 200, 1)).toEqual({ moved: false, jumped: true, rested: 0 });
    expect(viewStep(view, 200, 3)).toEqual({ moved: false, jumped: false, rested: 2 });
    expect(viewStep(view, 201.5, 3.1)).toEqual({ moved: true, jumped: false, rested: 0 });
    expect(viewStep(view, 400, 3.2)).toEqual({ moved: false, jumped: true, rested: 0 });
    expect(viewStep(view, 400, 0).rested).toBe(0);
    expect(aheadStep(0.4, 0, { moved: false, jumped: true, rested: 0 })).toBe(0);
    expect(aheadStep(0, 0, { moved: false, jumped: false, rested: SWEEP.seconds / 4 })).toBeCloseTo(0.25);
  });
  test('the first steps after standing move no band farther than the walk itself does, and the pieces come back to the view\'s own places', () => {
    const pace = 1.5;
    const steadyMove = pace / SWEEP.span;
    for (const stood of [0.8, 3.7, 8, 12.3])
      for (const way of [1, -1])
        for (const start of [110, 188, 230, 262]) {
          const view = { x: Number.NaN, seconds: 0 };
          const off = -18;
          let x = start;
          let seconds = 0;
          let ahead = 0;
          let last = -1;
          const frame = (): void => {
            const step = viewStep(view, x, seconds);
            const phase = phaseOf(x, 200, off);
            ahead = aheadStep(ahead, phase, step);
            const pos = sweepAt(phase + ahead);
            // a band seen on two frames running moved no farther than on a steady walk
            if (step.moved && pos >= 0 && last >= 0) expect(Math.abs(pos - last)).toBeLessThanOrEqual(steadyMove / SWEEP.duty + 1e-9);
            last = pos;
          };
          for (; seconds <= stood; seconds += 0.05) frame();
          for (let n = 0; n < 200; n++) { x += way * pace; seconds += 0.05; frame(); }
          expect(ahead).toBe(0);
          expect(last).toBe(sweepAt(phaseOf(x, 200, off)));
        }
  });
  test('a lantern\'s glint gives way to its own light: whole by day and while the lamps are half lit, none at night', () => {
    expect(lampGlintGain(0)).toBe(1);
    expect(lampGlintGain(0.5)).toBe(1);
    expect(lampGlintGain(0.75)).toBeCloseTo(0.5);
    expect(lampGlintGain(1)).toBe(0);
    expect(lampGlintGain(poolAt(13 * 60, 'lamp'))).toBe(1);
    expect(lampGlintGain(poolAt(19 * 60 + 30, 'lamp'))).toBe(0);
    expect(lampGlintGain(poolAt(60, 'lamp'))).toBe(0);
  });
  test('a lantern\'s streak is a narrow pass inside the lit glass alone', () => {
    // an 8 x 10 rect: bright glass in the middle, dark iron round it
    const w = 8, h = 10;
    const px = flat(w, h, 40);
    const lit: number[] = [];
    for (let y = 2; y < 8; y++) for (let x = 2; x < 6; x++) { px.set([240, 250, 110, 255], (y * w + x) * 4); lit.push(y * w + x); }
    const mid = streakShape(px, w, h, 0.5);
    const touched = [...mid].map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    expect(touched.length).toBeGreaterThan(0);
    expect(touched.length).toBeLessThan(lit.length);
    for (const i of touched) expect(lit).toContain(i);
    expect(Math.max(...mid)).toBe(255);
    expect(streakShape(px, w, h, 0).every((v) => v === 0)).toBe(true);
    expect(streakShape(px, w, h, 1).every((v) => v === 0)).toBe(true);
  });
  test('the band crosses from one side to the other, nothing at its two ends, and never past the headroom top', () => {
    const w = 30, h = 8;
    const px = flat(w, h, 100);
    const t = new Uint8Array(w * h).fill(1);
    const none = new Uint8Array(w * h);
    const centre = (m: Uint8Array): number => {
      let s = 0, n = 0;
      m.forEach((v, i) => { s += v * (i % w); n += v; });
      return s / n;
    };
    expect(bandShape('metal', px, w, h, t, none, 0).every((v) => v === 0)).toBe(true);
    expect(bandShape('metal', px, w, h, t, none, 1).every((v) => v === 0)).toBe(true);
    expect(centre(bandShape('metal', px, w, h, t, none, 0.3))).toBeLessThan(centre(bandShape('metal', px, w, h, t, none, 0.7)));
    const bright = flat(w, h, 235);
    const m = bandShape('metal', bright, w, h, t, none, 0.5);
    expect(235 / 255 + (Math.max(...m) / 255) * BAND_ADD.metal).toBeLessThanOrEqual(HEADROOM_TOP);
  });
  test('a wet stone lights its upper two thirds only', () => {
    const t = bandTexels('wet', flat(6, 9, 100), 6, 9);
    expect(t.slice(0, 36).every((v) => v === 1)).toBe(true);
    expect(t.slice(36).every((v) => v === 0)).toBe(true);
  });
  test('leaves wink only while the gust is over them, and a small part of that time', () => {
    for (let k = 0; k < 100; k++) expect(fleckAt(FLECK.gust, k / 10, 0)).toBe(0);
    let lit = 0;
    for (let k = 0; k < 10000; k++) if (fleckAt(0.8, k / 900, 0) > 0) lit++;
    expect(lit / 10000).toBeCloseTo(FLECK.duty, 1);
  });
  test('a crown\'s spots are few, inside it and apart', () => {
    const spots = leafSpots(flat(90, 100, 120), 90, 100, 3);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.length).toBeLessThanOrEqual(FLECK.spots);
    for (const p of spots) {
      expect(p.x).toBeGreaterThanOrEqual(5);
      expect(p.y).toBeLessThan(75);
    }
    for (const a of spots) for (const b of spots) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(14);
  });
});

describe('the standing highlight', () => {
  test('a river stone\'s painted ring of water takes none of it', () => {
    const px = new Uint8Array(4 * 6 * 4);
    for (let i = 0; i < 24; i++) px.set(i < 8 ? [30, 100, 110, 255] : [120, 110, 90, 255], i * 4);
    const t = bandTexels('wet', px, 4, 6);
    expect(t.slice(0, 8).every((v) => v === 0)).toBe(true);
    expect(t.slice(8, 12).every((v) => v === 1)).toBe(true);
  });
  const all = (w: number, h: number): Uint8Array => new Uint8Array(w * h).fill(1);
  const share = (m: Uint8Array): number => m.filter((v) => v === 255).length / m.length;
  test('every class carries well over 6% of its texels at full strength, at any hour of the day', () => {
    for (const sl of [-1.4, 0.22, 1.4]) {
      for (const cls of ['glass', 'wet'] as const) expect(share(standShape(cls, 12, 12, all(12, 12), sunAcross(sl)))).toBeGreaterThan(0.12);
    }
  });
  test('it lies on the sun\'s side and walks with the hour', () => {
    const cx = (m: Uint8Array): number => {
      let s = 0, n = 0;
      m.forEach((v, i) => { s += v * (i % 12); n += v; });
      return s / n;
    };
    for (const cls of ['glass', 'wet'] as const) expect(cx(standShape(cls, 12, 12, all(12, 12), sunAcross(-1.4)))).toBeLessThan(cx(standShape(cls, 12, 12, all(12, 12), sunAcross(1.4))));
  });
  test('the blend never takes a channel past the top, and a pixel already past it stays', () => {
    const px = new Uint8Array([40, 40, 60, 255, 252, 230, 200, 255]);
    const out = underStand('wet', px, new Uint8Array([255, 255]));
    expect(out[0]).toBeGreaterThan(40 + 0.9 * STAND_ALPHA.wet * (STAND_TOP * 255 - 40));
    expect(out[0]).toBeLessThanOrEqual(Math.round(STAND_TOP * 255));
    expect(out[4]).toBe(252);
  });
});

describe('a post\'s sun edge', () => {
  // a row: grass, outline, iron, iron, iron, outline, grass
  const row = [[90, 120, 20], [10, 10, 10], [90, 80, 70], [100, 90, 80], [95, 85, 75], [10, 10, 10], [90, 120, 20]];
  const px = new Uint8Array(7 * 6 * 4);
  for (let y = 0; y < 6; y++) row.forEach((c, x) => px.set([...c, 255], (y * 7 + x) * 4));
  const lit = (m: Uint8Array): number[] => [...m].flatMap((v, i) => (v ? [i % 7] : []));
  test('one texel a row, on the sun\'s side only, never on the ground', () => {
    expect(lit(ironEdge(px, 7, 6, 1))).toEqual([4, 4, 4, 4, 4, 4]);
    expect(lit(ironEdge(px, 7, 6, -1))).toEqual([2, 2, 2, 2, 2, 2]);
  });
  test('a pale stone is never blended past the cap', () => {
    const pale = new Uint8Array(12 * 12 * 4);
    for (let i = 0; i < 144; i++) pale.set([230, 215, 170, 255], i * 4);
    expect(standShape('wet', 12, 12, new Uint8Array(144).fill(1), 0.6, pale).every((v) => v === 0)).toBe(true);
    for (let i = 0; i < 144; i++) pale.set([190, 180, 150, 255], i * 4);
    const out = underStand('wet', pale, standShape('wet', 12, 12, new Uint8Array(144).fill(1), 0.6, pale));
    expect(Math.max(...out.filter((_, i) => i % 4 !== 3))).toBeLessThanOrEqual(STAND_CAP);
  });
});
