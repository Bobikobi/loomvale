/**
 * The walls and their shade are drawn only in the rectangles that hold them (game/src/wall-rects.ts). The rectangles are the land's file `game/painted/valley-v1.walls.json`; the walls they
 * are held against are the real pictures' alpha, kept in the fixture as run lengths, with the sha256 of each picture: when the land's walls are painted anew the shas no longer agree and
 * this test asks for `pnpm painted:walls`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHADE_REACH, type PxRect, parseWalls, wallCuts } from '../src/wall-rects';

const json = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fix = json('./fixtures/valley-walls-alpha.json') as { width: number; height: number; plates: Record<string, string>; units: PxRect[]; runs: [x: number, y: number, n: number][] };
const raw = json('../painted/valley-v1.walls.json') as { plates: Record<string, string>; solid: Record<string, string> };
const manifest = json('../painted/valley-v1.json') as { files: { path: string; sha256: string }[] };
const data = parseWalls(raw, 'valley-v1')!;

const REDO = 'the land\'s walls or ground pictures changed (game/painted/valley-v1.json): run `pnpm painted:walls` and commit the two files it writes';

const { width: W, height: H } = fix;
const wall = new Uint8Array(W * H);
for (const [x, y, n] of fix.runs) wall.fill(1, y * W + x, y * W + x + n);

/** every pixel within `r` px of a wall pixel, along rows and then columns */
function grown(r: number): Uint8Array {
  let from = wall;
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    const to = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!from[y * W + x]) continue;
      for (let k = -r; k <= r; k++) {
        const [px, py] = [x + k * dx, y + k * dy];
        if (px >= 0 && py >= 0 && px < W && py < H) to[py * W + px] = 1;
      }
    }
    from = to;
  }
  return from;
}

/** how many rectangles lie over each pixel of the land */
function cover(full = false): Uint8Array {
  const n = new Uint8Array(W * H);
  for (const u of fix.units) for (const r of wallCuts(data, u, full)) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) n[(u.y + y) * W + u.x + x]!++;
  return n;
}

describe('the walls are drawn where there is wall, on the real valley', () => {
  const n = cover();

  it('reads the pictures the land ships now', () => {
    const now = Object.fromEntries(manifest.files.filter((f) => /^tiles\/walls-\d/.test(f.path)).map((f) => [f.path, f.sha256]));
    expect(Object.keys(now)).toHaveLength(fix.units.length);
    expect(raw.plates, REDO).toEqual(now);
    expect(fix.plates, REDO).toEqual(now);
    // and every ground picture was read as solid, as it is now: those are drawn with the blending off
    expect(raw.solid, REDO).toEqual(Object.fromEntries(manifest.files.filter((f) => /^tiles\/ground-\d/.test(f.path)).map((f) => [f.path, f.sha256])));
  });

  it('leaves no wall pixel outside, nor a pixel its shade can reach', () => {
    expect(fix.runs.length).toBeGreaterThan(0);
    const reach = grown(SHADE_REACH);
    let out = 0;
    let reached = 0;
    for (let i = 0; i < n.length; i++) {
      reached += reach[i]!;
      if (reach[i] && !n[i]) out++;
    }
    expect(reached).toBeGreaterThan(fix.runs.reduce((a, r) => a + r[2], 0));
    expect(out).toBe(0);
  });

  it('draws no pixel twice (the shade is a multiply: twice is darker)', () => {
    expect(n.reduce((a, v) => Math.max(a, v), 0)).toBe(1);
  });

  it('keeps every rectangle inside its unit', () => {
    for (const u of fix.units) for (const r of wallCuts(data, u)) {
      expect(Math.min(r.x, r.y)).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(u.w);
      expect(r.y + r.h).toBeLessThanOrEqual(u.h);
      expect(Math.min(r.w, r.h)).toBeGreaterThan(0);
    }
  });

  it('is worth it: under a tenth of the land, few draws, and none for a unit without walls', () => {
    expect(n.reduce((a, v) => a + v, 0) / n.length).toBeLessThan(0.1);
    const counts = fix.units.map((u) => wallCuts(data, u).length);
    expect(Math.max(...counts)).toBeLessThanOrEqual(12);
    const empty = fix.units.filter((u) => u.y > 0);
    expect(empty).toHaveLength(2);
    for (const u of empty) expect(wallCuts(data, u)).toEqual([]);
  });
});

describe('the whole unit is drawn', () => {
  const unit = fix.units[0]!;
  const whole = [{ x: 0, y: 0, w: unit.w, h: unit.h }];
  it('under the lever', () => expect(wallCuts(data, unit, true)).toEqual(whole));
  it('on a land without the file', () => expect(wallCuts(undefined, unit)).toEqual(whole));
  it('when the file is another land\'s or not one this build reads', () => {
    for (const bad of [undefined, null, {}, { ...raw, scene: 'other' }, { ...raw, format: 2 }, { ...raw, rects: [[1, 2, 3]] }, { ...raw, rects: [[0, 0, 4, -1]] }, { ...raw, rects: undefined }]) expect(parseWalls(bad, 'valley-v1')).toBeUndefined();
  });
  it('when a rectangle crosses the unit\'s edge (the units were cut anew)', () => {
    const crossing = parseWalls({ ...raw, rects: [[unit.w - 4, 10, 8, 8]] }, 'valley-v1');
    expect(wallCuts(crossing, unit)).toEqual(whole);
  });
});
