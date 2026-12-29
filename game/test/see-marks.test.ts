/**
 * The window opens for whoever is hidden where they are DRAWN (see-marks.ts): beside a trunk the row she sorts by lies over her soles, and a kit tree over her counts though it has no window of its own.
 * The heights are the ones read in the game on 25.12.2026: the small oak at 25.69,15.5 (row 11 art px over the soles) and the oak to fell at 1,13 (row 15 over them).
 */
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { silhouettePoints } from '../src/painted-silhouette';
import { pointBox } from '../src/see-box';
import { HiddenBody } from '../src/see-hidden';
import { drawnShare, figurePoints, inFrame, markStanding, pointsUnder, type Mask } from '../src/see-marks';

const ART = 4;
const sheet = readPng(join(CONTENT_DIR, 'kit/core/chars/human_down.png'));
const POINTS = silhouettePoints(sheet.data, sheet.width, { x: 0, y: 0, w: 128, h: 128 }, 3, 1);
/** the same as the game draws her on the painted land */
const FULL = silhouettePoints(sheet.data, sheet.width, { x: 0, y: 0, w: 128, h: 128 }, 3, 50 / 67);
const TOP = Math.max(...POINTS.map((p) => p[1]));
const full = (w: number, h: number): Mask => ({ w, h, d: new Uint8Array(w * h).fill(1) });
const picture = (left: number, top: number, w: number, h: number, frame: Mask, more: object = {}) => ({ x: left, y: top, depth: 2, visible: true, alpha: 1, flipX: false, originX: 0, originY: 0, displayWidth: w, displayHeight: h, frame, ...more });
/** a solid picture over her from `low` to `high` art px over her soles, wider than she is */
const crown = (low: number, high: number, more: object = {}) => picture(-10, -high / ART, 20, (high - low) / ART, full(80, high - low), more);
const marks = (sole: number, over: ReturnType<typeof picture>[], read = (m: Mask): Mask => m, points: readonly (readonly [number, number])[] = POINTS): HiddenBody => {
  const body = new HiddenBody();
  const pts = figurePoints(points, 0, sole, 1, ART);
  markStanding(body, pts, pointBox(pts), 1, over, read);
  return body;
};
const hidden = (sole: number, ...over: ReturnType<typeof picture>[]): boolean => {
  const body = marks(sole, over);
  body.settle(POINTS);
  return body.now;
};

describe('she is hidden by what is drawn over her, where she is drawn', () => {
  test('world points reuse the supplied pairs and keep the coordinates for both facings', () => {
    const points = [[2, 4], [-6, 8]] as const;
    const into: [number, number][] = [];
    expect(figurePoints(points, 10, 20, 1, ART, 0.5, into)).toEqual([[10.5, 19.5], [8.5, 19]]);
    const first = into[0];
    expect(figurePoints(points, 10, 20, -1, ART, 0.5, into)).toBe(into);
    expect(into).toEqual([[9.5, 19.5], [11.5, 19]]);
    expect(into[0]).toBe(first);
    expect(figurePoints([], 10, 20, 1, ART, 0.5, into)).toEqual([]);
  });

  test('a crown over her face opens the window; her points hung from a trunk’s row, 15 art px over her soles, miss it', () => {
    const face = crown(Math.round(TOP * 0.55), Math.round(TOP * 0.95));
    expect(hidden(0, face), 'from her drawn sole').toBe(true);
    expect(hidden(-15 / ART, face), 'from the row she sorts by').toBe(false);
  });

  test('idle she is drawn less tall than her points: a crown over the lower two thirds of her drawn head opens the window, by points fitted to it', () => {
    const idle = readPng(join(CONTENT_DIR, 'kit/core/chars/human_idle_front.png'));
    const scale = 0.698 * (50 / 67);
    const drawn = Math.max(...silhouettePoints(idle.data, idle.width, { x: 0, y: 0, w: 128, h: 128 }, 1, scale).map((p) => p[1]));
    const top = Math.max(...FULL.map((p) => p[1]));
    expect([Math.round(drawn), Math.round(top)]).toEqual([49, 54]);
    const over = crown(Math.round(drawn * 0.7), Math.round(drawn * 0.88));
    const open = (up: number): boolean => {
      const body = new HiddenBody();
      const pts = figurePoints(FULL, 0, 0, 1, ART, up);
      markStanding(body, pts, pointBox(pts), 1, [over], (m: Mask) => m);
      body.settle(FULL);
      return body.now;
    };
    expect(open(1), 'points of the walking sheet').toBe(false);
    expect(open(drawnShare(drawn, top)), 'fitted to the drawn height').toBe(true);
    expect([drawnShare(60, top), drawnShare(0, top), drawnShare(50, 0)], 'a load over her head, an empty frame, no points yet').toEqual([1, 1, 1]);
  });

  test('a kit oak over a third of her and a painted crown over another third hide her together, and neither alone', () => {
    const [oak, painted] = [crown(Math.round(TOP * 0.32), Math.round(TOP * 0.62)), crown(0, Math.round(TOP * 0.32))];
    expect([hidden(0, oak), hidden(0, painted)]).toEqual([false, false]);
    expect(hidden(0, oak, painted)).toBe(true);
  });

  test('a few leaves at her shoulder hide nobody, nor does a tree behind her or one not yet grown in', () => {
    expect(hidden(0, picture(0.5, (-TOP * 0.8) / ART, 20, (TOP * 0.3) / ART, full(80, 16)))).toBe(false);
    expect(hidden(0, crown(0, 60, { depth: 0.5 }))).toBe(false);
    expect(hidden(0, crown(0, 60, { alpha: 0.1 }))).toBe(false);
  });

  test('a plant out of its hours, shown at 0.55, is seen through and hides nobody; one gathered and grown back covers', () => {
    expect(hidden(0, crown(0, 60, { alpha: 0.55 }))).toBe(false);
    expect(hidden(0, crown(0, 60, { alpha: 1 }))).toBe(true);
  });

  test('a plant out of her reach has no pixel read, and one in reach has', () => {
    let reads = 0;
    const read = (m: Mask): Mask => { reads++; return m; };
    marks(0, [picture(30, -10, 10, 10, full(4, 4)), picture(-10, 20, 20, 10, full(4, 4)), picture(-10, -60, 20, 10, full(4, 4))], read);
    expect(reads).toBe(0);
    marks(0, [crown(0, 20)], read);
    expect(reads).toBe(1);
  });

  test('a mirrored picture is read mirrored, and a clear pixel marks nothing', () => {
    const two = [[-4, 8], [4, 8]] as const;
    const half: Mask = { w: 2, h: 1, d: [1, 0] };
    const of = (frame: Mask, flipX: boolean): boolean[] => { const b = marks(0, [picture(-2, -4, 4, 4, frame, { flipX })], undefined, two); return [b.marked(0), b.marked(1)]; };
    expect(of(half, false)).toEqual([true, false]);
    expect(of(half, true)).toEqual([false, true]);
    expect(of({ w: 2, h: 1, d: [0, 0] }, false)).toEqual([false, false]);
  });
});

describe('a tree one can fell opens its own window by what lies under it', () => {
  const pts = figurePoints(POINTS, 0, 0, 1, ART);
  const under = (s: ReturnType<typeof picture>): number => pointsUnder(s, pts, pointBox(pts), 1, (m: Mask) => m);

  test('its crown over her counts though another picture marked her first; behind her, or seen through, it counts nothing', () => {
    const head = crown(Math.round(TOP * 0.6), Math.round(TOP * 1.1));
    const body = marks(0, [head]);
    expect(POINTS.some((_, k) => body.marked(k))).toBe(true);
    expect(under(head)).toBeGreaterThan(20);
    expect(under({ ...head, depth: 0.5 })).toBe(0);
    expect(under({ ...head, alpha: 0.4 })).toBe(0);
    expect(under({ ...head, visible: false })).toBe(0);
  });

  test('a mirrored tree is read, and its window laid, the other way round in its own frame', () => {
    // leaves in the left half of the frame alone: mirrored, they stand right of its middle; the frame reaches from 4 art px under her soles to 76 over them, past her highest point (72)
    const half: Mask = { w: 80, h: 80, d: Uint8Array.from({ length: 6400 }, (_, i) => (i % 80 < 40 ? 1 : 0)) };
    const beside = { ...picture(0, -76 / ART, 20, 20, half), originX: 0.5 };
    const left = pts.filter(([x]) => x < 0).length;
    expect(under(beside)).toBe(left);
    expect(under({ ...beside, flipX: true })).toBe(pts.filter(([x]) => x >= 0).length);
    const tree = { x: 10, y: 20, depth: 2, visible: true, alpha: 1, flipX: false, originX: 0.5, originY: 1, displayWidth: 30, displayHeight: 40, width: 240, height: 320, rotation: 0 };
    expect(inFrame(tree, 5, 0, ART)).toEqual({ x: 80, y: 160, scale: 2 });
    expect(inFrame({ ...tree, flipX: true }, 5, 0, ART)).toEqual({ x: 160, y: 160, scale: 2 });
    // leaning 0.05 to the right about its foot: the leaf that stood 20 over the foot is where it was in the frame
    const lean = inFrame({ ...tree, rotation: 0.05 }, 10 + 20 * Math.sin(0.05), 20 - 20 * Math.cos(0.05), ART);
    expect([lean.x, lean.y]).toEqual([expect.closeTo(120), expect.closeTo(160)]);
  });
});
