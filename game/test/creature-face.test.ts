import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FACE_DEPTH, HIDE_SHARE, faceFloor, hideLimit, slotJitter } from '../src/painted-blades-core';

/** A PNG (8 bit RGBA, not interlaced) as RGBA bytes: the kit's sheets are this and nothing else. */
function png(path: string): { w: number; h: number; rgba: Uint8Array } {
  const b = readFileSync(new URL(path, import.meta.url));
  let w = 0;
  let h = 0;
  const idat: Buffer[] = [];
  for (let o = 8; o < b.length; ) {
    const n = b.readUInt32BE(o);
    const type = b.toString('ascii', o + 4, o + 8);
    if (type === 'IHDR') {
      w = b.readUInt32BE(o + 8);
      h = b.readUInt32BE(o + 12);
    }
    if (type === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + n));
    o += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const out = new Uint8Array(w * h * 4);
  const stride = w * 4;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= 4 ? out[y * stride + x - 4]! : 0;
      const up = y > 0 ? out[(y - 1) * stride + x]! : 0;
      const ul = y > 0 && x >= 4 ? out[(y - 1) * stride + x - 4]! : 0;
      const p = Math.abs(a + up - ul - a) <= Math.abs(a + up - ul - up) && Math.abs(a + up - ul - a) <= Math.abs(a + up - ul - ul) ? a : Math.abs(a + up - ul - up) <= Math.abs(a + up - ul - ul) ? up : ul;
      out[y * stride + x] = (v + (f === 0 ? 0 : f === 1 ? a : f === 2 ? up : f === 3 ? (a + up) >> 1 : p)) & 255;
    }
  }
  return { w, h, rgba: out };
}

/** One 128 px frame of a creature's sheet. */
function frame(sheet: { w: number; h: number; rgba: Uint8Array }, n: number): Uint8Array {
  const out = new Uint8Array(128 * sheet.h * 4);
  for (let y = 0; y < sheet.h; y++) out.set(sheet.rgba.subarray((y * sheet.w + n * 128) * 4, (y * sheet.w + n * 128 + 128) * 4), y * 128 * 4);
  return out;
}

function lowestRow(rgba: Uint8Array, w: number, h: number): number {
  for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3]! > 128) return y;
  return -1;
}

const WOLF = png('../../content/kit/core/creatures/wolf_idle_front.png');
const ROE = png('../../content/kit/core/creatures/roe_idle_front.png');

describe('the face of a creature that looks at the player', () => {
  it('ends where the wolf front sheet shows its muzzle, a handful of rows over the paws (the kit names its eye at 65, 80)', () => {
    for (let n = 0; n < 8; n++) {
      const f = frame(WOLF, n);
      const floor = faceFloor(f, 128, WOLF.h, 65, 80);
      const foot = lowestRow(f, 128, WOLF.h);
      // the muzzle reaches row 88 or 89 of the frame: the floor is below the eyes and no lower than the muzzle's tip
      expect(floor).toBeGreaterThanOrEqual(86);
      expect(floor).toBeLessThanOrEqual(90);
      expect(foot - floor).toBeGreaterThanOrEqual(8);
      expect(foot - floor).toBeLessThanOrEqual(14);
    }
  });
  it('never runs further down the body than a share of the face width, so a roe is not held whole above the grass', () => {
    const f = frame(ROE, 0);
    const floor = faceFloor(f, 128, ROE.h, 74, 63);
    expect(floor).toBeGreaterThan(63);
    expect(floor - 63).toBeLessThanOrEqual(Math.ceil(FACE_DEPTH * 30));
  });
  it('keeps a pixel row of the face clear: the hide stops at the clearance, and at the share where the face is high', () => {
    expect(hideLimit(59, HIDE_SHARE.large, 10)).toBe(10);
    expect(hideLimit(59, HIDE_SHARE.large, undefined)).toBe(29.5);
    expect(hideLimit(49, HIDE_SHARE.large, 47)).toBe(24.5);
  });
});

describe('the lift jitter of a creature skirt', () => {
  it('is the slot\'s own, the same every frame, within the amplitude, and spreads over the slots', () => {
    for (const amp of [1, 2]) {
      const seen = new Set<number>();
      for (let slot = 0; slot < 40; slot++) {
        const j = slotJitter(slot, amp);
        expect(j).toBe(slotJitter(slot, amp));
        expect(Math.abs(j)).toBeLessThanOrEqual(amp);
        seen.add(j);
      }
      expect(seen.size).toBe(2 * amp + 1);
    }
  });
});
