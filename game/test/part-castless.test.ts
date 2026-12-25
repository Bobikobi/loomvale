import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { clipCastless, maskOfAlpha } from '../src/cast.js';
import { type PieceStand, type Stands, castlessBoxes, parseStands } from '../src/painted-stand.js';
import { type SheetMaps, contactFoot, rasterCaster } from '../src/pool-casters.js';

const file = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../painted/valley-v1.${name}.json`, import.meta.url), 'utf8')) as T;
const HUT = 'a7d128923c96';
/** Piece 561, a course of the terrace wall: the wall below it is in the ground, so a cast from its foot drew a dark streak over the wall's face. */
const TERRACE = '4262c50fea0f';

/** A sheet of one w x h frame, opaque everywhere `solid` says so. */
function sheet(w: number, h: number, solid: (x: number, y: number) => boolean): SheetMaps {
  const nw = Math.ceil(w / 2);
  const nh = Math.ceil(h / 2);
  const normal = new Uint8ClampedArray(nw * nh * 4).fill(128);
  const alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) alpha[y * w + x] = solid(x, y) ? 255 : 0;
  return { normal, nw, nh, alpha, aw: w, ah: h };
}

// a house 20 wide and 30 tall whose walls end on row 19, with a fence drawn into the same picture (two posts, columns 2 and 17, from row 10 to 29) and a rail between them on row 12
const solid = (x: number, y: number): boolean => y <= 19 || ((x === 2 || x === 17) && y <= 29);
const maps = sheet(20, 30, solid);
const FENCE: [number, number, number, number][] = [[2, 10, 2, 29], [17, 10, 17, 29]];
const view = (castless?: [number, number, number, number][]) => ({ bx: 0, by: 0, bw: 20 / 4, bh: 30 / 4, cutX: 0, cutY: 0, cutW: 20, cutH: 30, flipX: false, footY: 30 / 4, ...(castless ? { castless } : {}) });
const lowest = (r: ReturnType<typeof rasterCaster>): number => contactFoot(r, r.mask)!.low;
const footAt = (r: ReturnType<typeof rasterCaster>, col: number): number => contactFoot(r, r.mask)!.foot[col]!;

describe('a part that casts nothing (cast: false)', () => {
  test('night: the contact reads the posts as the feet without the flag, the walls with it', () => {
    const whole = rasterCaster(view(), maps, 4, 0, 0);
    const flagged = rasterCaster(view(FENCE), maps, 4, 0, 0);
    expect(lowest(whole)).toBe(29);
    expect(lowest(flagged)).toBe(19);
    // the post columns end above the walls' feet: no contact line under them; a wall column keeps its own
    expect(footAt(flagged, 2)).toBeLessThan(10);
    expect(footAt(flagged, 17)).toBeLessThan(10);
    expect(footAt(flagged, 8)).toBe(19);
    // the raster itself keeps every texel: the fence is still drawn and lit
    expect(flagged.count).toBe(whole.count);
  });

  test('a body with no flagged part reads exactly as before: the same mask and the same feet', () => {
    const a = rasterCaster(view(), maps, 4, 0, 0);
    const b = rasterCaster(view([]), maps, 4, 0, 0, a);
    expect(b.noCast).toBeUndefined();
    expect(Array.from(b.mask)).toEqual(Array.from(a.mask));
    expect(Array.from(contactFoot(b, b.mask)!.foot)).toEqual(Array.from(contactFoot(a, a.mask)!.foot));
  });

  test('a raster laid again over a flagged one forgets its flags (night)', () => {
    const flagged = rasterCaster(view(FENCE), maps, 4, 0, 0);
    const again = rasterCaster(view(), maps, 4, 0, 0, flagged);
    expect(again.noCast).toBeUndefined();
    expect(lowest(again)).toBe(29);
  });

  test("noon: the mask's feet are the walls' and the other bits are as they were; no boxes gives the very same bits", () => {
    const bits = new Uint8Array(20 * 30);
    for (let y = 0; y < 30; y++) for (let x = 0; x < 20; x++) bits[y * 20 + x] = solid(x, y) ? 1 : 0;
    expect(clipCastless(bits, 20, 30, [])).toBe(bits);
    const cut = clipCastless(bits, 20, 30, FENCE);
    expect(maskOfAlpha(bits, 20, 30).feet).toBe(29);
    expect(maskOfAlpha(cut, 20, 30).feet).toBe(19);
    for (let i = 0; i < bits.length; i++) {
      const x = i % 20;
      const y = (i - x) / 20;
      const inBox = FENCE.some((b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
      expect(cut[i]).toBe(inBox ? 0 : bits[i]);
    }
    // the whole bits are not touched
    expect(bits[29 * 20 + 2]).toBe(1);
  });
});

describe("the valley's parts that cast nothing", () => {
  const raw = file<Stands>('stand');
  const stands = parseStands(raw, 'valley-v1')!;

  test('only the hut and one stretch of the terrace wall name any, and the reader keeps the flag', () => {
    const named = Object.entries(stands.pieces).filter(([, st]) => castlessBoxes(st).length > 0);
    expect(named.filter(([id]) => id !== HUT).map(([id]) => id)).toEqual([TERRACE]);
    expect(castlessBoxes(undefined)).toEqual([]);
    expect(castlessBoxes({ parts: [{ box: [0, 0, 1, 1], ground: 2 }, { box: [3, 3, 4, 4], ground: 5, cast: false }] })).toEqual([[3, 3, 4, 4]]);
  });

  test('a flag that is not false costs its own piece only', () => {
    const bad = { format: 1, scene: 'valley-v1', pieces: { aaaaaaaaaaaa: { parts: [{ box: [0, 0, 1, 1], ground: 2, cast: true }] }, bbbbbbbbbbbb: { base: [[0, 5]] } } };
    expect(Object.keys(parseStands(bad, 'valley-v1')!.pieces)).toEqual(['bbbbbbbbbbbb']);
  });

  const hut = (stands.pieces[HUT] ?? {}) as PieceStand;
  const boxes = castlessBoxes(hut);
  const covered = (x: number, y: number): boolean => boxes.some((b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
  // the hut's new fence on the last row the house's walls reach (132): post 2 (x 50-58), the rail and posts 3 and 4 (x 70-99); the house's own pixels there are x 104-107
  test.skipIf(boxes.length === 0)('the hut: the fence columns cast nothing at row 132 and below, the house keeps its own columns, posts 3 and 4 too', () => {
    for (let x = 50; x <= 58; x++) expect(covered(x, 132), `x ${x}`).toBe(true);
    for (let x = 70; x <= 99; x++) expect(covered(x, 132), `x ${x}`).toBe(true);
    for (const x of [72, 75, 78]) expect(covered(x, 147), `post 3 foot ${x}`).toBe(true);
    for (const x of [93, 96, 99]) expect(covered(x, 149), `post 4 foot ${x}`).toBe(true);
    for (let x = 104; x <= 107; x++) expect(covered(x, 132), `x ${x}`).toBe(false);
    for (let x = 118; x <= 121; x++) expect(covered(x, 130), `x ${x}`).toBe(false);
  });
});
