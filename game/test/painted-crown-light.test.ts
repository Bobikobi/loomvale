import { expect, test } from 'vitest';

import { sunAt, SUN_TODAY } from '../src/cast';
import { crownCorners, crownFrame, crownPixel, crownShare, cutCrownTint, setCrownShare, unpackCrown } from '../src/painted-crown-light';

const frameAt = (minute: number, weather = 1, held = false) => crownFrame(sunAt(SUN_TODAY, minute), minute, 0.4, weather, held);
const leaf = [0.22, 0.39, 0.10] as const;
const lit = [0.20, 0.34, 0.09] as const;
const bark = [0.38, 0.22, 0.10] as const;

function tint(tl = 0, tr = 0, bl = 0, br = 0) {
  return {
    tint2TopLeft: tl, tint2TopRight: tr, tint2BottomLeft: bl, tint2BottomRight: br,
    setTint2(topLeft = 0, topRight = topLeft, bottomLeft = topLeft, bottomRight = topLeft) {
      this.tint2TopLeft = topLeft;
      this.tint2TopRight = topRight;
      this.tint2BottomLeft = bottomLeft;
      this.tint2BottomRight = bottomRight;
      return this;
    },
  };
}
const pixel = (frame: ReturnType<typeof frameAt>, u: number, share = 1, relief = 0.97) => crownPixel(lit, leaf, relief, [u, 0.4, share], frame);

test('morning gold faces right and evening gold faces left, away from the cast shadow', () => {
  const am = frameAt(510);
  const pm = frameAt(1050);
  expect(am[0]).toBeGreaterThan(0);
  expect(pm[0]).toBeLessThan(0);
  expect(pixel(am, 0.8)[0]).toBeGreaterThan(lit[0]);
  expect(pixel(am, 0.2)[0]).toBeLessThan(lit[0]);
  expect(pixel(pm, 0.2)[0]).toBeGreaterThan(lit[0]);
  expect(pixel(pm, 0.8)[0]).toBeLessThan(lit[0]);
  expect(pm[2]).toBeGreaterThan(am[2]);
  expect(pixel(pm, 0.2, 1, 0.97)[0]).toBeGreaterThan(pixel(pm, 0.2, 1, 0.6)[0]);
});

test('a flip swaps tint corners and a stand row keeps its position in the crown', () => {
  const box = { x: 4, y: 0, w: 92, h: 80 };
  const whole = { x: 0, y: 0, w: 100, h: 100 };
  const row = { x: 27, y: 32, w: 46, h: 1 };
  const [tl, tr, bl, br] = crownCorners(box, whole);
  expect(crownCorners(box, whole, true)).toEqual([tr, tl, br, bl]);
  const source = tint(tl, tr, bl, br);
  setCrownShare(source, 0.5);
  const cut = tint();
  cutCrownTint(cut, source, row.x / whole.w, row.y / whole.h, (row.x + row.w) / whole.w, (row.y + row.h) / whole.h);
  const corners = [cut.tint2TopLeft, cut.tint2TopRight, cut.tint2BottomLeft, cut.tint2BottomRight];
  const [a, b, c, d] = corners.map(unpackCrown);
  expect(corners.map((packed) => packed & 255)).toEqual([128, 128, 128, 128]);
  expect(a![0]).toBeCloseTo(0.25, 2);
  expect(b![0]).toBeCloseTo(0.75, 2);
  expect(a![1]).toBeCloseTo(0.4, 2);
  expect(c![1]).toBeCloseTo(33 / 80, 2);
  expect(c![0]).toBe(a![0]);
  expect(d![0]).toBe(b![0]);
  expect(pixel(frameAt(1050), unpackCrown(tr)[0])).toEqual(pixel(frameAt(1050), unpackCrown(crownCorners(box, whole, true)[0])[0]));
});

test('no crown, another tree’s shade, bark, noon, night and nogold are exact identities', () => {
  const pm = frameAt(1050);
  expect(unpackCrown(0)[2]).toBe(0);
  expect(pixel(pm, 0.2, 0)).toBe(lit);
  expect(pixel(pm, 0.2, crownShare(0.2, 0))).toBe(lit);
  expect(crownPixel(lit, bark, 1, [0.2, 0.4, 1], pm)).toBe(lit);
  for (const frame of [frameAt(720), frameAt(0), frameAt(1050, 1, true)]) {
    expect(frame[2]).toBe(0);
    expect(pixel(frame, 0.2)).toBe(lit);
  }
});

test('cloud and rain use the one sun strength, with a fifth left under either', () => {
  const pm = frameAt(1050);
  const open = pixel(pm, 0.2);
  const cloud = pixel(pm, 0.2, crownShare(0, 1));
  const rain = pixel(frameAt(1050, 0.2), 0.2);
  expect(cloud[0]).toBeGreaterThan(lit[0]);
  expect(cloud[0] - lit[0]).toBeCloseTo((open[0] - lit[0]) / 5, 8);
  expect(rain[0]).toBeCloseTo(cloud[0], 8);
});
