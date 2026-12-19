import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLOSE_MS, FLOOR_DEPTH, GLOW_FLOOR, GLOW_TOP, GLOW_WALL, LEAF_FRAMES, OPEN_MS, REVEAL_COLS, REVEAL_ROWS, SILL_ROWS, roomCell, type RoomKit, closedDoors, calm, flattenWall, floorLight, floorRows, SKIRT_ROWS, WALL_ROWS, frameOf, glowFrame, insideAt, insideOf, leafFrame, leafWidth, swing } from '../src/door-leaf';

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
    for (const [x, y] of [[W - 1, 10], [lw, 10], [lw, 0], [lw + 1, H - SILL_ROWS - 1]] as const) expect(at(x, y)).toEqual([...insideAt([30, 20, 10], x, y, W, H, 'l'), 255]);
    expect(Array.from(f.normal.slice((10 * W + W - 1) * 4, (10 * W + W - 1) * 4 + 4))).toEqual([128, 128, 255, 255]);
    // the threshold rows are the picture's own, door open or shut: the stone does not move with the leaf
    for (let y = H - SILL_ROWS; y < H; y++) for (let x = 0; x < W; x++) expect(Array.from(f.colour.slice((y * W + x) * 4, (y * W + x) * 4 + 4))).toEqual(Array.from(colour.slice((y * W + x) * 4, (y * W + x) * 4 + 4)));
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
  const sill = H - SILL_ROWS - 1;

  it('keeps the lintel shaded and lifts the back wall a little toward the floor', () => {
    expect(luma(px(8, 0))).toBeLessThan(luma(inside));
    expect(luma(px(8, 10))).toBeGreaterThan(luma(inside));
    expect(luma(px(8, 14))).toBeGreaterThan(luma(px(8, 10)));
  });

  it('lights a strip of floor: widest at the sill, narrower and fainter inward, none past FLOOR_DEPTH', () => {
    const width = (r: number) => Array.from({ length: W }, (_, x) => floorLight(x, r, W, 'l')).filter((v) => v > 0).length;
    expect(width(0)).toBe(W - REVEAL_COLS);
    for (let r = 1; r < FLOOR_DEPTH; r++) expect(width(r)).toBeLessThanOrEqual(width(r - 1));
    expect(width(FLOOR_DEPTH - 1)).toBeLessThan(width(0));
    expect(width(FLOOR_DEPTH)).toBe(0);
    for (let r = 1; r < FLOOR_DEPTH; r++) expect(floorLight(8, r, W, 'l')).toBeLessThan(floorLight(8, r - 1, W, 'l'));
    // the strip is lit and warm where the back wall above it is dark and grey
    const lit = px(8, sill);
    const wall = px(8, sill - FLOOR_DEPTH - 2);
    expect(luma(lit)).toBeGreaterThan(luma(wall) * 3);
    expect(lit[0] - lit[2]).toBeGreaterThan(wall[0] - wall[2]);
    // a row of the strip is darker the deeper it lies
    for (let r = 1; r < FLOOR_DEPTH - 1; r++) expect(luma(px(8, sill - r))).toBeLessThan(luma(px(8, sill - r + 1)));
  });

  it("shows the wall's thickness on the far side, away from the hinge: REVEAL_COLS columns of the wall's face, not the dark", () => {
    for (let k = 0; k < REVEAL_COLS; k++) expect(luma(px(W - 1 - k, 14))).toBeGreaterThan(luma(px(W - 1 - REVEAL_COLS - 1, 14)) * 1.5);
    expect(px(W - 1 - REVEAL_COLS, 14)).not.toEqual(px(W - 1, 14));
    // the strip of light stops at it; a door hinged on the right mirrors it
    expect(floorLight(W - 1, 0, W, 'l')).toBe(0);
    expect(floorLight(0, 0, W, 'r')).toBe(0);
    for (let y = 0; y < H - SILL_ROWS; y++) for (let x = 0; x < W; x++) expect(px(W - 1 - x, y, 'r')).toEqual(px(x, y, 'l'));
  });

  it('is whole numbers in range for every box', () => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const v of px(x, y)) expect(Number.isInteger(v) && v >= 0 && v <= 255).toBe(true);
  });
});

describe('the room light behind an open door', () => {
  const lamp: [number, number, number] = [216, 176, 101];
  const alphaAt = (g: Uint8ClampedArray, x: number, y: number) => g[(y * W + x) * 4 + 3]!;

  it('is clear over the leaf and over the threshold, the lamp`s colour over what the leaf frees', () => {
    for (let frame = 1; frame <= LEAF_FRAMES; frame++) {
      const g = glowFrame(W, H, frame, lamp, 'l');
      const lw = leafWidth(W, frame);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const o = (y * W + x) * 4;
          if (x < lw || y >= H - SILL_ROWS) expect(g[o + 3]).toBe(0);
          else expect([g[o], g[o + 1], g[o + 2]]).toEqual(lamp);
        }
      }
    }
  });

  it('lies on the floor strip at the sill, darker toward the lintel and the back, and never past the lit window', () => {
    const g = glowFrame(W, H, LEAF_FRAMES, lamp, 'l');
    const x = leafWidth(W, LEAF_FRAMES) + 4;
    const sill = H - SILL_ROWS - 1;
    expect(alphaAt(g, x, sill)).toBe(GLOW_FLOOR);
    expect(alphaAt(g, x, 0)).toBe(GLOW_TOP);
    for (let y = 1; y <= sill; y++) expect(alphaAt(g, x, y)).toBeGreaterThanOrEqual(alphaAt(g, x, y - 1));
    // the back wall stays under the foot of the wall's value, the strip's inner end meets it
    expect(alphaAt(g, x, sill - FLOOR_DEPTH)).toBeLessThanOrEqual(GLOW_WALL);
    // the lit window's glass is the lamp colour at full strength: no pixel of the room is that bright
    for (let i = 3; i < g.length; i += 4) expect(g[i]).toBeLessThanOrEqual(GLOW_FLOOR);
    expect(GLOW_FLOOR).toBeLessThan(255);
    // the wall's thickness takes half
    expect(alphaAt(g, W - 1, sill - 4)).toBeLessThan(alphaAt(g, W - 1 - REVEAL_COLS, sill - 4));
    // a door hinged on the right mirrors it
    const r = glowFrame(W, H, LEAF_FRAMES, lamp, 'r');
    for (let y = 0; y < H; y++) for (let x2 = 0; x2 < W; x2++) expect(alphaAt(r, W - 1 - x2, y)).toBe(alphaAt(g, x2, y));
  });
});

describe('the room cut from the kit', () => {
  const pix = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x, y), (y * w + x) * 4);
    return { w, h, data };
  };
  const FR = floorRows(H);
  // a floor of boards: a joint (dark) every sixth column running inward; a wall of one grey
  const kit: RoomKit = {
    floor: pix(W, FR, (x) => (x % 6 === 0 ? [40, 30, 20, 255] : [170, 120, 70, 255])),
    wall: flattenWall(pix(W, H, () => [90, 90, 90, 255])),
  };
  const lamp: [number, number, number] = [216, 176, 101];
  const luma = (c: readonly number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
  const sill = H - SILL_ROWS - 1;

  it('fills three quarters of the opening with floor, then the skirting, a strip of wall under the lintel and the wall`s thickness; the threshold is no part of it', () => {
    expect(FR).toBe(H - SILL_ROWS - REVEAL_ROWS - WALL_ROWS - SKIRT_ROWS);
    expect(FR / H).toBeGreaterThanOrEqual(0.7);
    expect(roomCell(kit, 8, sill, W, H, 'l')!.part).toBe('floor');
    expect(roomCell(kit, 8, REVEAL_ROWS + WALL_ROWS + SKIRT_ROWS, W, H, 'l')!.part).toBe('floor');
    expect(roomCell(kit, 8, REVEAL_ROWS + WALL_ROWS, W, H, 'l')!.part).toBe('skirt');
    expect(roomCell(kit, 8, REVEAL_ROWS, W, H, 'l')!.part).toBe('wall');
    expect(roomCell(kit, 8, 0, W, H, 'l')!.part).toBe('lintel');
    expect(roomCell(kit, W - 1, 14, W, H, 'l')!.part).toBe('reveal');
    expect(roomCell(kit, 8, H - 1, W, H, 'l')).toBeUndefined();
    // the joints of the floor run inward: the same column is a joint on every floor row
    for (let y = REVEAL_ROWS + WALL_ROWS + SKIRT_ROWS; y <= sill; y++) expect(roomCell(kit, 12, y, W, H, 'l')!.px).toEqual(roomCell(kit, 12, sill, W, H, 'l')!.px);
    expect(luma(roomCell(kit, 12, sill, W, H, 'l')!.px)).toBeLessThan(luma(roomCell(kit, 13, sill, W, H, 'l')!.px) / 2);
  });

  it('the floor grows a little narrower inward, the wall`s thickness taking the far side', () => {
    const width = (y: number) => Array.from({ length: W }, (_, x) => roomCell(kit, x, y, W, H, 'l')).filter((c) => c?.part === 'floor').length;
    const first = REVEAL_ROWS + WALL_ROWS + SKIRT_ROWS;
    for (let y = first + 1; y <= sill; y++) expect(width(y)).toBeGreaterThanOrEqual(width(y - 1));
    expect(width(first)).toBeLessThan(width(sill));
    expect(roomCell(kit, W - 3, first, W, H, 'l')!.part).toBe('side');
    // a door hinged on the right mirrors it
    for (let y = 0; y < H - SILL_ROWS; y++) for (let x = 0; x < W; x++) expect(roomCell(kit, W - 1 - x, y, W, H, 'r')).toEqual(roomCell(kit, x, y, W, H, 'l'));
  });

  it('shows the floor by day lit at the sill and in shade farther in, with its joints still seen, and the wall dim', () => {
    const at = (x: number, y: number) => insideAt([20, 20, 22], x, y, W, H, 'l', kit);
    const far = REVEAL_ROWS + WALL_ROWS + SKIRT_ROWS + 1;
    expect(luma(at(13, sill))).toBeGreaterThan(luma(at(13, far)) * 1.5);
    expect(luma(at(12, sill))).toBeLessThan(luma(at(13, sill)) / 2);
    expect(luma(at(13, far))).toBeGreaterThan(luma(at(8, REVEAL_ROWS)));
  });

  it('by night the lamp colours the floor and does not replace it: a joint stays dark, the far floor is darker than the near, and no pixel passes the lamp`s own colour', () => {
    const g = glowFrame(W, H, LEAF_FRAMES, lamp, 'l', kit);
    const px = (x: number, y: number) => [g[(y * W + x) * 4]!, g[(y * W + x) * 4 + 1]!, g[(y * W + x) * 4 + 2]!, g[(y * W + x) * 4 + 3]!];
    expect(luma(px(12, sill))).toBeLessThan(luma(px(13, sill)) * 0.7);
    expect(px(13, sill)[3]).toBeGreaterThan(px(13, REVEAL_ROWS + WALL_ROWS + SKIRT_ROWS + 1)[3]!);
    for (let i = 0; i < g.length; i += 4) for (let c = 0; c < 3; c++) expect(g[i + c]).toBeLessThanOrEqual(lamp[c]!);
  });

  it('calm takes a lone speckled pixel off and keeps a joint of four columns', () => {
    const p = pix(12, 12, (x, y) => (x >= 4 && x < 8 ? [30, 20, 10, 255] : x === 10 && y === 5 ? [250, 250, 250, 255] : [170, 120, 70, 255]));
    const c = calm(p);
    const at = (x: number, y: number) => c.data[(y * 12 + x) * 4]!;
    expect(at(10, 5)).toBe(170);
    expect(at(5, 5)).toBe(30);
    expect(at(2, 5)).toBe(170);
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
