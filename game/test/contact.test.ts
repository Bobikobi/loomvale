import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { CONTACT_AIM_L, FIGURE_ART_H, PAINTED_SCREEN_PX_PER_ART_PX, aimAlpha, beforePiece, behindTrunk, easeAlpha, feetBelowAnchor, feetOffset, lstar, paintedCameraZoom, phoneArtPx, phoneCameraZoom } from '../src/contact.js';

const AIM = { aim: 10.5, skip: 8, max: 0.75, cover: 0.7 };
// painted.ts CONTACT.aim is CONTACT_AIM_L (one name; the source line is checked below)
const TINT = 0x1b1a2e;

describe('the contact patch strength', () => {
  test('a jump of the target from 0 to 0.6 moves the drawn alpha by at most 0.05 in one 16 ms frame', () => {
    expect(easeAlpha(0, 0.6, 16)).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(easeAlpha(0.6, 0, 16)).toBeGreaterThanOrEqual(0.6 - 0.05 - 1e-9);
  });
  test('it settles on the target', () => {
    let a = 0;
    for (let i = 0; i < 200; i++) a = easeAlpha(a, 0.6, 16);
    expect(a).toBeCloseTo(0.6, 2);
  });
  test('it does not overshoot on a long frame', () => {
    expect(easeAlpha(0.2, 0.25, 1000)).toBeLessThanOrEqual(0.25);
  });
});

describe('the aim', () => {
  const light: [number, number, number] = [150, 140, 90];
  const L = lstar(...light);
  test('light ground gets a patch that darkens the band by about the aim', () => {
    const a = aimAlpha(light, L, L, TINT, AIM);
    expect(a).toBeGreaterThan(0.2);
    expect(a).toBeLessThanOrEqual(0.75);
  });
  test('ground already 8 L* under the ring gets nothing', () => {
    expect(aimAlpha(light, L, L + 8.5, TINT, AIM)).toBe(0);
  });
  test('the alpha never passes the clamp', () => {
    expect(aimAlpha([250, 250, 250], 98, 98, TINT, { ...AIM, aim: 60 })).toBe(0.75);
  });
  test('a darker target needs a stronger patch', () => {
    expect(aimAlpha(light, L, L, TINT, { ...AIM, aim: 12 })).toBeGreaterThan(aimAlpha(light, L, L, TINT, { ...AIM, aim: 9 }));
  });
});

describe('the feet offset', () => {
  test('is the median over frames of the middle of the lowest three rows, from the frame middle', () => {
    const w = 16, h = 16;
    // frame 0 and 1: feet at cols 4-7 (middle 6 -> -2); frame 2: an outlier at cols 10-13
    const feet = [[4, 7], [4, 7], [10, 13]];
    const at = (f: number, x: number, y: number): number => (y >= 13 && y <= 14 && x >= feet[f]![0]! && x <= feet[f]![1]! ? 255 : y < 12 && x === 8 ? 255 : 0);
    expect(feetOffset(3, w, h, at)).toBeCloseTo(6 - 8, 5);
  });
});

describe('how far under its ground point a figure is drawn standing', () => {
  test('is the standing frame\'s drawn sole less the point the sheet names', () => {
    // the elf's clip sheets stand on row 117 in every facing; the points they name differ
    expect(feetBelowAnchor(117, 91)).toBeCloseTo(26.7);
    expect(feetBelowAnchor(117, 100)).toBeCloseTo(17.7);
    expect(feetBelowAnchor(117, 103)).toBeCloseTo(14.7);
    // the elf's walk stride rests on its last frame
    expect(feetBelowAnchor(102, 90)).toBeCloseTo(12.7);
  });
  test('an empty frame moves nothing', () => {
    expect(feetBelowAnchor(-1, 100)).toBe(0);
  });
});

describe('the painted lands camera', () => {
  test('the default is 3 screen px per art px, camera zoom 12 on the 4-per-pixel grid', () => {
    expect(PAINTED_SCREEN_PX_PER_ART_PX).toBe(3);
    expect(paintedCameraZoom(4)).toBe(12);
  });
  test('figzoom still overrides, and a bad value falls back to the default', () => {
    expect(paintedCameraZoom(4, 4)).toBe(16);
    expect(paintedCameraZoom(4, 0)).toBe(12);
    expect(paintedCameraZoom(4, -2)).toBe(12);
  });
});

describe('the phone camera (zoom=auto)', () => {
  test('1080 high is the owner\'s 3, 390 high is 1, and a tall screen never drops below 1', () => {
    expect(phoneArtPx(1080)).toBe(3);
    expect(phoneArtPx(390)).toBe(1);
    expect(phoneArtPx(1)).toBe(1);
    expect(phoneArtPx(0)).toBe(1);
    expect(phoneArtPx(720)).toBe(2);
    expect(phoneArtPx(1440)).toBe(4);
  });
  test('the zoom is whole device pixels per art pixel: 1 css px at ratio 3 is 3 device px, a fractional ratio is rounded to whole', () => {
    expect(phoneCameraZoom(4, 1080, 1)).toBe(12);
    expect(phoneCameraZoom(4, 390, 1)).toBe(4);
    expect(phoneCameraZoom(4, 390, 3)).toBe(12);
    expect(phoneCameraZoom(4, 390, 2.625)).toBe(12);
    expect(phoneCameraZoom(4, 390, 2)).toBe(8);
    expect(Number.isInteger(phoneCameraZoom(4, 413, 2.75) / 4)).toBe(true);
    expect(phoneCameraZoom(4, 390, 0)).toBe(4);
  });
  test('the figure keeps her share of the height at every phone height (FIGURE_ART_H art px of 1080 at zoom 3: 50 = 13.9%)', () => {
    const share = (cssH: number): number => (FIGURE_ART_H * phoneArtPx(cssH)) / cssH;
    const ref = share(1080);
    for (const h of [360, 390, 412, 600, 720, 1080, 1440]) expect(Math.abs(share(h) - ref)).toBeLessThan(0.05);
  });
});

test('behindTrunk names the disc a body stands against from the north, and none from beside, south or far north', () => {
  const discs = [{ x: 100, y: 200, r: 9 }, { x: 108, y: 195, r: 9 }];
  expect(behindTrunk(100, 183, discs, 14, 32, 44)).toBe(195);
  expect(behindTrunk(80, 190, discs, 14, 32, 44)).toBe(200);
  expect(behindTrunk(70, 183, discs, 14, 32, 44)).toBe(Infinity);
  expect(behindTrunk(100, 217, discs, 14, 32, 44)).toBe(Infinity);
  expect(behindTrunk(100, 160, discs, 14, 32, 44)).toBe(Infinity);
});

test('beside a foot with her soles past the thing\'s row she is before it, and another thing\'s foot does not put her behind it', () => {
  // the thing sorts by row 222; a neighbour's foot stands south of her
  const [thing, neighbour] = [{ x: 100, y: 180, r: 4, front: 222 }, { x: 130, y: 195, r: 4 }];
  const [soles, reach] = [44, 32];
  // soles on row 222: not past it, she is behind
  expect(behindTrunk(115, 178, [thing], 14, reach, soles)).toBe(180);
  expect(beforePiece(115, 178, [thing], 14, reach, soles)).toBe(-Infinity);
  // one px on
  expect(behindTrunk(115, 179, [thing], 14, reach, soles)).toBe(Infinity);
  expect(beforePiece(115, 179, [thing], 14, reach, soles)).toBe(222);
  // in the air her soles count for nothing: the order is the feet's alone
  expect(behindTrunk(115, 179, [thing], 14, reach, -Infinity)).toBe(180);
  expect(beforePiece(115, 185, [thing], 14, reach, -Infinity)).toBe(-Infinity);
  // the neighbour still puts her behind itself
  expect(behindTrunk(115, 179, [thing, neighbour], 14, reach, soles)).toBe(195);
  expect(beforePiece(115, 179, [thing, neighbour], 14, reach, soles)).toBe(222);
});

describe('her contact patch against the elder (DECISIONS 2026-12-19)', () => {
  test('aims 17 L* under the ring: on cobble the patch takes the band to the elder\'s share, 0.45 to 0.6 strength', () => {
    const cobble: [number, number, number] = [150, 135, 105];
    const L = lstar(...cobble);
    const a = aimAlpha(cobble, L, L, 0x1b1a2e, { aim: CONTACT_AIM_L, skip: 8, max: 0.75, cover: 0.7 });
    expect(CONTACT_AIM_L).toBe(17);
    expect(a).toBeGreaterThan(0.45);
    expect(a).toBeLessThan(0.6);
    expect(a).toBeGreaterThan(aimAlpha(cobble, L, L, 0x1b1a2e, { aim: 10.5, skip: 8, max: 0.75, cover: 0.7 }));
  });
});

test('painted.ts takes its contact aim from CONTACT_AIM_L, never a literal', () => {
  const src = readFileSync(new URL('../src/painted.ts', import.meta.url), 'utf8');
  expect(src).toMatch(/const CONTACT = \{[^}]*aim: CONTACT_AIM_L,/);
});
