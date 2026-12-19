import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLOSE_MS, GLOW_FLOOR, GLOW_TOP, LEAF_FRAMES, OPEN_MS, closedDoors, frameOf, glowFrame, insideAt, insideOf, leafFrame, leafWidth, swing } from '../src/door-leaf';

const W = 20;
const H = 31;
function box(): { colour: Uint8ClampedArray; normal: Uint8ClampedArray } {
  const colour = new Uint8ClampedArray(W * H * 4);
  const normal = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      colour.set([40 + x * 9, 90 + y * 3, 60 + ((x * 7 + y) % 50), 255], o);
      normal.set([100 + x, 120 + y, 250, 255], o);
    }
  }
  return { colour, normal };
}

describe('the door leaf', () => {
  it('at rest shows no image: a door closed is the picture as it is', () => {
    expect(frameOf(0)).toBe(0);
    expect(frameOf(-1)).toBe(0);
    expect(frameOf(Number.NaN)).toBe(0);
  });

  it("every pixel of a frame is a pixel of the box's own picture or of the inside: no colour is made, no pixel blended", () => {
    const { colour, normal } = box();
    const used = new Set<string>();
    for (let i = 0; i < colour.length; i += 4) used.add(`${colour[i]},${colour[i + 1]},${colour[i + 2]}`);
    for (let frame = 1; frame <= LEAF_FRAMES; frame++) {
      const f = leafFrame(colour, normal, W, H, frame, [10, 10, 10], 'l');
      const lw = leafWidth(W, frame);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < lw; x++) {
          const o = (y * W + x) * 4;
          expect(used.has(`${f.colour[o]},${f.colour[o + 1]},${f.colour[o + 2]}`)).toBe(true);
        }
      }
    }
  });

  it('only narrows as it opens, never under one px, and the inside takes what the leaf frees', () => {
    let last = W + 1;
    for (let f = 1; f <= LEAF_FRAMES; f++) {
      const w = leafWidth(W, f);
      expect(w).toBeLessThanOrEqual(last);
      expect(w).toBeGreaterThanOrEqual(1);
      last = w;
    }
    const { colour, normal } = box();
    const f = leafFrame(colour, normal, W, H, LEAF_FRAMES, [30, 20, 10], 'l');
    const lw = leafWidth(W, LEAF_FRAMES);
    const at = (x: number, y: number) => Array.from(f.colour.slice((y * W + x) * 4, (y * W + x) * 4 + 4));
    // what the leaf frees shows the inside, as the room's depth shades it
    for (const [x, y] of [[W - 1, 10], [lw, 10], [lw, 0], [lw + 1, H - 1]] as const) expect(at(x, y)).toEqual([...insideAt([30, 20, 10], x, y, W, H, 'l'), 255]);
    expect(Array.from(f.normal.slice((10 * W + W - 1) * 4, (10 * W + W - 1) * 4 + 4))).toEqual([128, 128, 255, 255]);
    // the hinge column is the box's own first column
    expect(at(0, 10).slice(0, 3)).toEqual(Array.from(colour.slice((10 * W) * 4, (10 * W) * 4 + 3)));
  });

  it('the swing takes OPEN_MS to open and CLOSE_MS to close, and rests at 0 and 1', () => {
    let t = 0;
    for (let ms = 0; ms < OPEN_MS; ms += 10) t = swing(t, true, 10);
    expect(t).toBe(1);
    for (let ms = 0; ms < CLOSE_MS; ms += 10) t = swing(t, false, 10);
    expect(t).toBe(0);
    expect(swing(1, true, 50)).toBe(1);
    expect(swing(0, false, 50)).toBe(0);
    expect(frameOf(1)).toBe(LEAF_FRAMES);
    expect(frameOf(0.01)).toBe(1);
  });

  it('the inside takes the darker half of the open doors, and a fallback when none can be read', () => {
    const d = new Uint8ClampedArray([200, 200, 200, 255, 10, 10, 10, 255, 20, 20, 20, 255, 210, 210, 210, 255, 12, 12, 12, 255, 18, 18, 18, 255, 220, 220, 220, 255, 16, 16, 16, 255, 14, 14, 14, 255, 205, 205, 205, 255]);
    const c = insideOf([d]);
    expect(Math.max(...c)).toBeLessThan(25);
    expect(insideOf([])).toEqual([26, 20, 24]);
  });
});

describe('the room seen through the opening', () => {
  const inside: [number, number, number] = [30, 22, 26];
  const px = (x: number, y: number, hinge: 'l' | 'r' = 'l') => insideAt(inside, x, y, W, H, hinge);
  const luma = (c: readonly number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;

  it('keeps the lintel shaded and lifts the dark a little toward the floor, never to a lit room', () => {
    const top = luma(px(8, 0));
    const mid = luma(px(8, 14));
    const low = luma(px(8, H - 5));
    expect(top).toBeLessThan(luma(inside));
    expect(mid).toBeGreaterThan(luma(inside));
    expect(low).toBeGreaterThan(mid);
    expect(low).toBeLessThan(80);
  });

  it('shows a hint of floor on the last rows: warmer and lighter than the dark above, the first row the lightest', () => {
    const above = px(8, H - 4);
    const f0 = px(8, H - 3);
    const f1 = px(8, H - 2);
    const f2 = px(8, H - 1);
    expect(luma(f0)).toBeGreaterThan(luma(f1));
    expect(luma(f1)).toBeGreaterThan(luma(f2));
    expect(luma(f2)).toBeGreaterThan(luma(above));
    expect(f0[0] - f0[2]).toBeGreaterThan(above[0] - above[2]);
  });

  it('shades the two columns by the far jamb, on the side away from the hinge', () => {
    expect(luma(px(W - 1, 14))).toBeLessThan(luma(px(W - 4, 14)) * 0.7);
    expect(luma(px(W - 2, 14))).toBeLessThan(luma(px(W - 4, 14)) * 0.7);
    expect(luma(px(0, 14, 'r'))).toBeLessThan(luma(px(3, 14, 'r')) * 0.7);
    // the columns before them are the same dark
    expect(px(W - 3, 14)).toEqual(px(W - 4, 14));
  });

  it('is whole numbers in range for every box', () => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const v of px(x, y)) expect(Number.isInteger(v) && v >= 0 && v <= 255).toBe(true);
  });
});

describe('the room light behind an open door', () => {
  const lamp: [number, number, number] = [216, 176, 101];
  const alphaAt = (g: Uint8ClampedArray, x: number, y: number) => g[(y * W + x) * 4 + 3]!;

  it('is clear over the leaf and the lamp`s colour over what the leaf frees', () => {
    for (let frame = 1; frame <= LEAF_FRAMES; frame++) {
      const g = glowFrame(W, H, frame, lamp, 'l');
      const lw = leafWidth(W, frame);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const o = (y * W + x) * 4;
          if (x < lw) expect(g[o + 3]).toBe(0);
          else expect([g[o], g[o + 1], g[o + 2]]).toEqual(lamp);
        }
      }
    }
  });

  it('lies strongest on the floor and falls toward the lintel and the far jamb', () => {
    const g = glowFrame(W, H, LEAF_FRAMES, lamp, 'l');
    const x = leafWidth(W, LEAF_FRAMES) + 2;
    expect(alphaAt(g, x, H - 1)).toBe(GLOW_FLOOR);
    expect(alphaAt(g, x, 0)).toBe(GLOW_TOP);
    for (let y = 1; y < H; y++) expect(alphaAt(g, x, y)).toBeGreaterThanOrEqual(alphaAt(g, x, y - 1));
    expect(alphaAt(g, W - 1, H - 1)).toBeLessThan(GLOW_FLOOR);
    // a door hinged on the right mirrors it
    const r = glowFrame(W, H, LEAF_FRAMES, lamp, 'r');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(alphaAt(r, W - 1 - x, y)).toBe(alphaAt(g, x, y));
  });
});

// the four houses' feet in scene px (scene.json, valley-v1), as the painted land lays them
const FOOT: Record<string, { fx: number; fy: number }> = {
  '6d8881128304': { fx: 816, fy: 94 },
  '6ea03173f25e': { fx: 1576, fy: 162 },
  b57970513831: { fx: 1438, fy: 50 },
  c5cffaa0109c: { fx: 1155, fy: 89 },
};

describe('the valley doors', () => {
  const file = JSON.parse(readFileSync(join(__dirname, '../painted/valley-v1.openings.json'), 'utf8')) as { openings: Record<string, { kind: string; state: string; box: [number, number, number, number]; step: [number, number] | null }[]> };
  const ids = Object.keys(file.openings).filter((id) => file.openings[id]!.some((e) => e.kind === 'door' && e.state === 'closed'));

  it('the four houses drawn closed each get a leaf, and no door drawn open or arch gets one', () => {
    expect(ids.sort()).toEqual(['6d8881128304', '6ea03173f25e', 'b57970513831', 'c5cffaa0109c']);
    const objects = Object.keys(file.openings).map((id, i) => ({ i, ...(FOOT[id] ?? { fx: 4000, fy: 800 }), id }));
    const out = closedDoors(file.openings, (i) => objects[i]?.id, objects, [0, 0], []);
    expect(out.map((d) => d.house).sort()).toEqual(ids);
    expect(out.every((d) => !d.room)).toBe(true);
  });

  it("only the door nearest a room's door tile (within a tile) is marked room, and its leaf answers to the room's own tile", () => {
    const objects = Object.keys(file.openings).map((id, i) => ({ i, ...(FOOT[id] ?? { fx: 4000, fy: 800 }), id }));
    // the plate lies one tile in from the map's corner (origin 16, 16 world px); Pell's slot is (18, 1), the tile above the step her door is drawn at (18, 2)
    const out = closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16], [[18, 1]]);
    const rooms = out.filter((d) => d.room);
    expect(rooms.map((d) => d.house)).toEqual(['c5cffaa0109c']);
    expect(rooms[0]!.tile).toEqual([18, 1]);
    // a room with no door drawn within a tile marks none
    expect(closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16], [[3, 20]]).some((d) => d.room)).toBe(false);
  });
});
