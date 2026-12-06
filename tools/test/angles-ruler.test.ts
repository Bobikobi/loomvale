/** The view-angle ruler (issue #1169): the pitch of a flat round feature from its outline. */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { readPng } from '../src/pngcache';
import { discOf, FLAT_BAND_DEG, maskOf, pitchOfRatio, readFlatRound, type Mask } from '../src/angles/ruler';

/** A filled ellipse of the given full axes, level, on a canvas of `size`. */
function ellipse(size: number, major: number, minor: number, tilt = 0): Mask {
  const on = new Uint8Array(size * size);
  const c = size / 2;
  const t = (tilt * Math.PI) / 180;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const u = (dx * Math.cos(t) + dy * Math.sin(t)) / (major / 2);
      const v = (-dx * Math.sin(t) + dy * Math.cos(t)) / (minor / 2);
      if (u * u + v * v <= 1) on[y * size + x] = 1;
    }
  }
  return { w: size, h: size, on };
}

describe('pitchOfRatio', () => {
  it('is the angle whose sine is the ratio, clamped to 0..90', () => {
    expect(pitchOfRatio(0.5)).toBeCloseTo(30, 5);
    expect(pitchOfRatio(1)).toBeCloseTo(90, 5);
    expect(pitchOfRatio(0)).toBe(0);
    expect(pitchOfRatio(1.4)).toBeCloseTo(90, 5);
    expect(pitchOfRatio(-1)).toBe(0);
  });
});

describe('discOf on drawn ellipses of known pitch', () => {
  for (const pitch of [15, 25, 35, 50, 65, 80]) {
    it(`reads ${pitch} degrees from an ellipse whose short/long axis is sin(${pitch})`, () => {
      const major = 56;
      const d = discOf(ellipse(64, major, major * Math.sin((pitch * Math.PI) / 180)));
      expect(d).not.toBeNull();
      expect(Math.abs(d!.pitch - pitch)).toBeLessThan(3);
      expect(d!.fit).toBeGreaterThan(0.9);
    });
  }
  it('reads the same pitch whatever the size of the drawing (the shape of a 20 px ring against a 100 px one)', () => {
    const small = discOf(ellipse(32, 20, 20 * Math.sin((40 * Math.PI) / 180)))!;
    const big = discOf(ellipse(128, 100, 100 * Math.sin((40 * Math.PI) / 180)))!;
    expect(Math.abs(small.pitch - 40)).toBeLessThan(5);
    expect(Math.abs(big.pitch - 40)).toBeLessThan(2);
  });
  it('gives nothing for a shape too small or too thin to read', () => {
    expect(discOf({ w: 8, h: 8, on: new Uint8Array(64) })).toBeNull();
    const line = new Uint8Array(64 * 64);
    for (let x = 0; x < 64; x++) line[32 * 64 + x] = 1;
    expect(discOf({ w: 64, h: 64, on: line })).toBeNull();
  });
});

describe('readFlatRound', () => {
  it('fits a rectangle worse than an ellipse (the fit is a rough roundness hint, not the proof)', () => {
    const box = new Uint8Array(64 * 64);
    for (let y = 8; y < 40; y++) for (let x = 8; x < 56; x++) box[y * 64 + x] = 1;
    expect(readFlatRound({ w: 64, h: 64, on: box })!.fit).toBeLessThan(readFlatRound(ellipse(64, 56, 28))!.fit - 0.1);
  });
  it('warns when the shape is a scatter that fills little of its own ellipse', () => {
    const ring = new Uint8Array(64 * 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const r = Math.hypot(x - 32, y - 32); if (r > 28 && r < 31) ring[y * 64 + x] = 1; }
    expect(readFlatRound({ w: 64, h: 64, on: ring })!.warn.join(' ')).toMatch(/not round/);
  });
  it('warns when the long axis is not level', () => {
    const r = readFlatRound(ellipse(64, 56, 28, 40))!;
    expect(r.warn.join(' ')).toMatch(/tilted/);
  });
  it('is quiet for a clean level ellipse', () => {
    expect(readFlatRound(ellipse(64, 56, 28))!.warn).toEqual([]);
  });
});

describe('readFlatRound on renders of a flat ring of stones at a known pitch', () => {
  for (const pitch of [15, 35, 50, 70]) {
    it(`reads the ${pitch} degree render within the ruler's band`, () => {
      const png = readPng(join(import.meta.dirname, 'fixtures/angles', `stone-ring-${pitch}.png`));
      const r = readFlatRound(maskOf(png.data, png.width, png.height))!;
      expect(Math.abs(r.pitch - pitch)).toBeLessThanOrEqual(FLAT_BAND_DEG);
    });
  }
  it('reads a steeper render as steeper (the order of the four renders is kept)', () => {
    const at = (p: number) => {
      const png = readPng(join(import.meta.dirname, 'fixtures/angles', `stone-ring-${p}.png`));
      return readFlatRound(maskOf(png.data, png.width, png.height))!.pitch;
    };
    expect(at(15)).toBeLessThan(at(35));
    expect(at(35)).toBeLessThan(at(50));
    expect(at(50)).toBeLessThan(at(70));
  });
});

describe('maskOf', () => {
  it('cuts one frame out of a sheet and counts half-opaque pixels as on', () => {
    const w = 4;
    const h = 1;
    const data = new Uint8Array(w * h * 4);
    data[3] = 255; // x=0 on
    data[7] = 127; // x=1 off
    data[11] = 128; // x=2 on
    const m = maskOf(data, w, h, { x: 1, w: 2 });
    expect(m.w).toBe(2);
    expect([...m.on]).toEqual([0, 1]);
  });
});
