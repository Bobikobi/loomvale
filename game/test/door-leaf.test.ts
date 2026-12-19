import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLOSE_MS, LEAF_FRAMES, OPEN_MS, closedDoors, frameOf, insideOf, leafFrame, leafWidth, swing } from '../src/door-leaf';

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
    expect(at(W - 1, 10)).toEqual([30, 20, 10, 255]);
    expect(at(lw, 10)).toEqual([30, 20, 10, 255]);
    expect(at(lw, 0)).toEqual([21, 14, 7, 255]);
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
    // the plate lies one tile in from the map's corner (origin 16, 16 world px); Pell's slot is (17, 1) and her door is drawn at (18, 2)
    const out = closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16], [[17, 1]]);
    const rooms = out.filter((d) => d.room);
    expect(rooms.map((d) => d.house)).toEqual(['c5cffaa0109c']);
    expect(rooms[0]!.tile).toEqual([17, 1]);
    // a room with no door drawn within a tile marks none
    expect(closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16], [[3, 20]]).some((d) => d.room)).toBe(false);
  });
});
