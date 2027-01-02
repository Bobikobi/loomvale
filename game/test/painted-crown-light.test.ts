import { existsSync, readFileSync } from 'node:fs';

import { expect, test } from 'vitest';

import { sunAt, SUN_TODAY } from '../src/cast';
import { coord, crownCorners, crownFrame, crownJoins, crownPixel, crownShare, crownStrip, cutCrownTint, mountCrown, mountPiece, plateCrownBox, setCrownShare, sharesOf, unpackCrown } from '../src/painted-crown-light';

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

const painted = (name: string): unknown => {
  const file = new URL(`../painted/valley-v1${name}.json`, import.meta.url);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
};
const ids = painted('.pieces') as { pieces: Record<string, string> };
/** The tall crown in the woods by 26,21: its left half and trunk are piece 385, its right half is piece 340, cut apart along the column between x 1555 and 1556. */
const WOOD = [
  { i: 340, kind: 'oak', x0: 1556, y0: 908, w: 41, h: 79 },
  { i: 372, kind: 'oak', x0: 1348, y0: 952, w: 73, h: 110 },
  { i: 385, kind: 'oak', x0: 1403, y0: 905, w: 155, h: 186 },
  { i: 36, kind: 'bush', x0: 1700, y0: 905, w: 40, h: 30 },
];
const joins = crownJoins(painted('.crown-joins'), 'valley-v1', WOOD, (i) => ids.pieces[i]);

test('the gold runs on across the cut of a crown that lies in two pieces', () => {
  const pm = frameAt(1050);
  const red = (i: number, x: number, y: number, of: typeof joins): number => {
    const o = WOOD.find((p) => p.i === i)!;
    const sprite = { ...tint(), flipX: false };
    mountPiece(sprite, o, plateCrownBox(o, of.get(i)), 0);
    const [tl, tr, bl] = [sprite.tint2TopLeft, sprite.tint2TopRight, sprite.tint2BottomLeft].map(unpackCrown);
    const u = tl![0] + (tr![0] - tl![0]) * ((x - o.x0) / o.w);
    const v = tl![1] + (bl![1] - tl![1]) * ((y - o.y0) / o.h);
    return Math.round(crownPixel(lit, leaf, 0.97, [u, v, 1], pm)[0] * 255);
  };
  const jump = (y: number, of: typeof joins): number => Math.abs(red(385, 1556, y, of) - red(340, 1556, y, of));
  for (const y of [915, 925, 935, 945]) {
    // the fault as it stood, a box to each piece: the red of one leaf went from 27 to 95 and up at the cut
    expect(jump(y, new Map())).toBeGreaterThan(60);
    expect(jump(y, joins)).toBeLessThanOrEqual(3);
  }
});

test('a piece of its own keeps its box, its mesh corners and its share', () => {
  const o = WOOD[3]!;
  const [a, b] = [{ ...tint(), flipX: false }, { ...tint(), flipX: false }];
  mountPiece(a, o, plateCrownBox(o, joins.get(36)), 6);
  mountCrown(b, o.w + 12, o.h, o.w, o.h);
  expect(joins.get(36)).toBeUndefined();
  expect(a.tint2BottomRight).toBe(b.tint2BottomRight);
  expect(a.tint2TopLeft).toBe(b.tint2TopLeft);
  expect([coord(0), coord(1)]).toEqual([64, 191]);
  const join = joins.get(340)!;
  // one shaded foot of three takes a third of the sun from the whole crown, never from one side of a cut
  const shares = sharesOf((k) => (k === 0 ? 0 : 1));
  expect([0, 1, 2].map((k) => shares(k, join))).toEqual([2 / 3, 2 / 3, 2 / 3]);
  expect([shares(0), shares(3)]).toEqual([0, 1]);
});

test('the joins file is of this cut of the land (`pnpm painted:crown-joins` writes it anew)', () => {
  const file = painted('.crown-joins') as { from: string; joins: string[][] };
  const { files } = painted('') as { files: { path: string; sha256: string }[] };
  const known = new Set(Object.values(ids.pieces));
  const named = file.joins.flat();
  expect(file.from).toBe(files.find((f) => f.path === 'scene.json')!.sha256);
  expect(named.filter((id) => !known.has(id))).toEqual([]);
  expect(new Set(named).size).toBe(named.length);
  expect(Math.min(...file.joins.map((g) => g.length))).toBeGreaterThan(1);
});

test('a clump that holds only some columns of its crown takes the light of those columns, not the whole crown\'s span', () => {
  const at = { x: 5, y: 3 };
  const bush = { w: 40, h: 30 };
  const [wide, high] = [256, 64];
  const box = { x: -10, y: 0, w: 60, h: 30 };
  const place = crownStrip(at, bush, box, wide, high);
  // the corner of column c, row r of clump n, as meshGeometry (painted-clump-mesh.ts) lays it
  const corner = (n: number, c: number, r: number): number => place((at.x + n * (bush.w + 1) + c) / wide, 1 - (at.y + r) / high);
  for (const n of [0, 1, 2]) for (const c of [0, 7, 21, bush.w]) for (const r of [0, 12, bush.h])
    expect(corner(n, c, r), `clump ${n}, column ${c}, row ${r}`).toBe((coord((c + 10) / 60) << 16) | (coord(r / 30) << 8));
});
