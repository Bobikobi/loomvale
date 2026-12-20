import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { clipSolidRows, maskOfAlpha } from '../src/cast.js';
import { type Stands, parseStands } from '../src/painted-stand.js';
import { type SheetMaps, contactFoot, rasterCaster } from '../src/pool-casters.js';

const file = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../painted/valley-v1.${name}.json`, import.meta.url), 'utf8')) as T;

/** A sheet of one w x h frame, opaque everywhere `solid` says so. */
function sheet(w: number, h: number, solid: (x: number, y: number) => boolean): SheetMaps {
  const nw = Math.ceil(w / 2);
  const nh = Math.ceil(h / 2);
  const normal = new Uint8ClampedArray(nw * nh * 4).fill(128);
  const alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) alpha[y * w + x] = solid(x, y) ? 255 : 0;
  return { normal, nw, nh, alpha, aw: w, ah: h };
}

// a house 20 wide and 30 tall whose walls end on row 19, with a fence drawn into the same picture down to row 29 (two posts, at columns 2 and 17)
const HOUSE_LAST = 19;
const solid = (x: number, y: number): boolean => y <= HOUSE_LAST || ((x === 2 || x === 17) && y <= 29);
const maps = sheet(20, 30, solid);
const view = (castFeet?: number) => ({ bx: 0, by: 0, bw: 20 / 4, bh: 30 / 4, cutX: 0, cutY: 0, cutW: 20, cutH: 30, flipX: false, footY: 30 / 4, ...(castFeet === undefined ? {} : { castFeet }) });
const lowest = (r: ReturnType<typeof rasterCaster>): number => contactFoot(r, r.mask)!.low;

describe("a piece's last casting row (castFeet)", () => {
  test('the contact reads the fence posts as the feet without it, the walls with it (night)', () => {
    const whole = rasterCaster(view(), maps, 4, 0, 0);
    const clipped = rasterCaster(view(HOUSE_LAST), maps, 4, 0, 0);
    expect(whole.cast).toBeUndefined();
    expect(lowest(whole)).toBe(29);
    expect(lowest(clipped)).toBe(HOUSE_LAST);
    // the raster itself keeps every texel: the fence is still drawn and lit
    expect(clipped.count).toBe(whole.count);
  });

  test('a body with no castFeet reads exactly as before: its mask and feet are the whole body', () => {
    const a = rasterCaster(view(), maps, 4, 0, 0);
    const b = rasterCaster(view(), maps, 4, 0, 0, a);
    expect(Array.from(b.mask)).toEqual(Array.from(a.mask));
    expect(Array.from(contactFoot(b, b.mask)!.foot)).toEqual(Array.from(contactFoot(a, a.mask)!.foot));
  });

  test('a raster laid again over a clipped one forgets its clip (night)', () => {
    const clipped = rasterCaster(view(HOUSE_LAST), maps, 4, 0, 0);
    const again = rasterCaster(view(), maps, 4, 0, 0, clipped);
    expect(again.cast).toBeUndefined();
    expect(lowest(again)).toBe(29);
  });

  test("the day's mask ends on that row too: its feet are the walls', and the walls' bits are as they were", () => {
    const bits = new Uint8Array(20 * 30);
    for (let y = 0; y < 30; y++) for (let x = 0; x < 20; x++) bits[y * 20 + x] = solid(x, y) ? 1 : 0;
    const whole = maskOfAlpha(bits, 20, 30);
    const cut = maskOfAlpha(clipSolidRows(bits, 20, 30, HOUSE_LAST), 20, 30);
    expect(whole.feet).toBe(29);
    expect(cut.feet).toBe(HOUSE_LAST);
    const rows = clipSolidRows(bits, 20, 30, HOUSE_LAST);
    expect(Array.from(rows.subarray(0, 20 * (HOUSE_LAST + 1)))).toEqual(Array.from(bits.subarray(0, 20 * (HOUSE_LAST + 1))));
    expect(rows.subarray(20 * (HOUSE_LAST + 1)).every((v) => v === 0)).toBe(true);
    // the whole bits are not touched
    expect(bits[29 * 20 + 2]).toBe(1);
  });
});

describe("the valley's castFeet", () => {
  const raw = file<Stands>('stand');
  test('no piece but the hut names one, so every other piece with parts casts exactly as before', () => {
    const named = Object.entries(raw.pieces).filter(([, st]) => st.castFeet !== undefined);
    // the hut's own row arrives with its fence (the yard pass); until then none names one
    expect(named.filter(([id]) => id !== 'a7d128923c96').map(([id]) => id)).toEqual([]);
    expect(parseStands(raw, 'valley-v1')!.pieces).toEqual(raw.pieces);
  });

  test('a bad castFeet costs its own piece only', () => {
    const bad = { format: 1, scene: 'valley-v1', pieces: { aaaaaaaaaaaa: { base: [[0, 5]], castFeet: -1 }, bbbbbbbbbbbb: { base: [[0, 5]], castFeet: 7 } } };
    expect(Object.keys(parseStands(bad, 'valley-v1')!.pieces)).toEqual(['bbbbbbbbbbbb']);
  });
});
