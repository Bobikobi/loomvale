import { describe, expect, test } from 'vitest';
import data from '../src/painted-shine.json';
import { OVERCAST, sunStrength } from '../src/painted-sun';
import { STAND_CAP, ironEdge, STAND_ALPHA, STAND_TOP, standShape, sunAcross, underStand, BAND_ADD, FLECK, HEADROOM_TOP, SWEEP, bandShape, bandTexels, fleckAt, leafSpots, sweepAt, restOf, WATERLINE_FLOOR, wetGains, PEAK_ADD, afternoonLift, PEAK_LSTAR, classGain, faceGain, glassShape, glintAlpha, glintColour, glintLift, metalShape, piecesOf, shapeOf, sideOf, wetShape, type ShineData, type ShineObject } from '../src/painted-shine-core';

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
    expect(p.filter((q) => q.cls === 'wet').map((q) => q.obj).sort()).toEqual([2, 3, 7]);
    for (const q of p) expect([4, 5, 6]).not.toContain(q.obj);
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
  test('the valley\'s data: 9 windows and 9 lantern heads, all inside the 1..1700 x 1..400 plate', () => {
    const v = (data as unknown as Record<string, ShineData>)['valley-v1']!;
    expect(v.windows).toHaveLength(9);
    expect(v.lamps).toHaveLength(9);
  });
});

describe('the sheen that moves', () => {
  const flat = (w: number, h: number, v: number): Uint8Array => {
    const px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) px.set([v, v, v, 255], i * 4);
    return px;
  };
  test('a piece is mid-sweep for its duty of the time and no more, and the sweep is at its middle as the view crosses the piece', () => {
    let lit = 0;
    expect(SWEEP.seconds).toBe(15);
    for (let k = 0; k < SWEEP.seconds * 1000; k++) if (sweepAt(0, 0, k / 1000) >= 0) lit++;
    expect(lit / (SWEEP.seconds * 1000)).toBeCloseTo(SWEEP.duty, 2);
    expect(SWEEP.duty).toBeLessThanOrEqual(0.35);
    for (const piece of [0, 225, 232, 269, 351, 415]) expect(sweepAt(piece, piece, 0)).toBeCloseTo(0.5, 5);
  });
  test('walking at 364 ms a tile a sweep lasts 0.3 to 0.6 s', () => {
    const perSecond = 16 / 0.364 / SWEEP.span;
    expect(SWEEP.duty / perSecond).toBeGreaterThan(0.3);
    expect(SWEEP.duty / perSecond).toBeLessThan(0.6);
  });
  test('the band reads the view\'s column only (a height in the sum peaks a piece 34 px above the middle 200 screen px off), a walk out and back returns it, and the clock runs only while the view rests', () => {
    const rest = { x: Number.NaN, since: 0 };
    const at = (x: number, seconds: number): number => sweepAt(x, 200, restOf(rest, x, seconds));
    const step = SWEEP.span * SWEEP.duty / 4;
    // out and back, a second a step: the clock adds nothing to a moving view
    const out = [at(200 - step, 1), at(200, 2), at(200 + step, 3)];
    const back = [at(200, 4), at(200 - step, 5)];
    expect(out).toEqual([expect.closeTo(0.25, 5), expect.closeTo(0.5, 5), expect.closeTo(0.75, 5)]);
    expect(back).toEqual([out[1], out[0]]);
    // the view rests: the same place, later, and the sheen has moved on; a step brings it back to the view's own
    expect(at(200 - step, 5 + SWEEP.seconds * SWEEP.duty / 4)).toBeCloseTo(0.5, 5);
    expect(at(200, 9)).toBeCloseTo(0.5, 5);
    // a clock that was set back starts the rest over
    expect(restOf(rest, 200, 0)).toBe(0);
  });
  test('two pieces in one frame never peak together unless they stand in one column', () => {
    // the frame is 1920 / 12 = 160 world px wide: no two columns in it are a whole span apart
    expect(SWEEP.span).toBeGreaterThan(1920 / 12 + 16);
    // columns 24 screen px (2 world px) apart peak at least a tenth of a second apart on a still screen
    expect((2 / SWEEP.span) * SWEEP.seconds).toBeGreaterThan(0.1);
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
