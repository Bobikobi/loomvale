import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLOSE_MS, FLOOR_DEPTH, GLOW_FLOOR, GLOW_TOP, GLOW_WALL, LEAF_FRAMES, OPEN_MS, REVEAL_COLS, SILL_ROWS, roomCell, type RoomPicture, ROOM_BASE, ROOM_PEAK, ROOM_JAMB, SPILL_UPPER, SPILL_LOWER, DOOR_FLOOR, closedDoors, fitRoom, floorLight, openingCols, openingRows, frameOf, glowFrame, insideAt, insideOf, lampDim, leafFrame, leafWidth, swing } from '../src/door-leaf';
import { ROOM_DOORS } from '../src/room-door';
import { HOME_COLS as COLS } from '../src/room-home';
import { loadBundle } from '../../tools/test/helpers/world';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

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

describe('the drawn room', () => {
  const OW = openingCols(W);
  const OH = openingRows(H);
  // a stand-in picture the size of the opening: the top 11 rows wall (flat grey), a floor of tiles under it (a dark joint every fourth column)
  const room: RoomPicture = (() => {
    const data = new Uint8ClampedArray(OW * OH * 4);
    for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) data.set(y < 11 ? [150, 140, 120, 255] : x % 4 === 0 ? [40, 30, 20, 255] : [190, 120, 70, 255], (y * OW + x) * 4);
    return { w: OW, h: OH, data, wall: 11 };
  })();
  const lamp: [number, number, number] = [216, 176, 101];
  const luma = (c: readonly number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
  const sill = H - SILL_ROWS - 1;
  const x0 = W - OW;

  it('the opening is the box less the leaf at its widest and less the threshold', () => {
    expect(OW).toBe(15);
    expect(OH).toBe(29);
    expect(roomCell(room, x0, 0, W, H, 'l')).toBeDefined();
    expect(roomCell(room, x0 - 1, 0, W, H, 'l')).toBeUndefined();
    expect(roomCell(room, x0, H - 1, W, H, 'l')).toBeUndefined();
    expect(roomCell(room, x0, 10, W, H, 'l')!.wall).toBe(true);
    expect(roomCell(room, x0, 11, W, H, 'l')!.wall).toBe(false);
    // a door hinged on the right shows the picture the other way round
    for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) expect(roomCell(room, W - 1 - (x0 + x), y, W, H, 'r')!.px).toEqual(roomCell(room, x0 + OW - 1 - x, y, W, H, 'l')!.px);
  });

  it('fitRoom keeps a picture of the opening`s size as it is and takes another by nearest pixel, never blending', () => {
    expect(fitRoom(room, OW, OH)).toBe(room);
    const big = fitRoom(room, 30, 58);
    expect([big.w, big.h, big.wall]).toEqual([30, 58, 22]);
    const seen = new Set<string>();
    for (let i = 0; i < big.data.length; i += 4) seen.add(`${big.data[i]},${big.data[i + 1]},${big.data[i + 2]}`);
    expect([...seen].sort()).toEqual(['150,140,120', '190,120,70', '40,30,20'].sort());
  });

  it('by day the room keeps its picture: the wall dim, the floor in shade, lifting to full at the sill, the joints still seen', () => {
    const at = (x: number, y: number) => insideAt([20, 20, 22], x, y, W, H, 'l', room);
    expect(luma(at(x0 + 3, sill))).toBeGreaterThan(luma(at(x0 + 3, 14)) * 1.3);
    expect(luma(at(x0 + 4, sill))).toBeLessThan(luma(at(x0 + 3, sill)) / 2);
    expect(luma(at(x0 + 3, 14))).toBeGreaterThan(luma(at(x0 + 3, 4)) * 0.8);
  });

  it('by night, with the window lit, the room is lit evenly: warm, brightest in the middle, a little over the sill, and never past the lit window', () => {
    const g = glowFrame(W, H, LEAF_FRAMES, lamp, 'l', room);
    const a = (x: number, y: number) => g[(y * W + x) * 4 + 3]!;
    const col = (x: number, y: number) => [g[(y * W + x) * 4]!, g[(y * W + x) * 4 + 1]!, g[(y * W + x) * 4 + 2]!];
    // clear over the leaf
    for (let y = 0; y < H; y++) for (let x = 0; x < x0; x++) expect(a(x, y)).toBe(0);
    // every pixel of the opening carries at least ROOM_BASE (the jamb its share), the middle carries the most, none passes ROOM_PEAK
    let peak = 0;
    for (let y = 0; y < OH; y++) {
      for (let x = x0; x < W; x++) {
        const v = a(x, y);
        expect(v).toBeGreaterThanOrEqual(Math.floor(ROOM_BASE * ROOM_JAMB));
        expect(v).toBeLessThanOrEqual(ROOM_PEAK);
        if (x < W - REVEAL_COLS) expect(v).toBeGreaterThanOrEqual(ROOM_BASE);
        peak = Math.max(peak, v);
      }
    }
    expect(peak).toBeGreaterThan(ROOM_BASE + (ROOM_PEAK - ROOM_BASE) * 0.9);
    expect(a(x0 + 8, 11)).toBeGreaterThan(a(x0 + 1, 2));
    expect(a(x0 + 8, 11)).toBeGreaterThan(a(x0 + 1, sill));
    // the sill's two rows take a little
    expect(a(x0 + 5, H - 2)).toBe(SPILL_UPPER);
    expect(a(x0 + 5, H - 1)).toBe(SPILL_LOWER);
    expect(ROOM_PEAK).toBeLessThan(GLOW_FLOOR);
    // the lamp colours the picture and does not replace it: a joint stays darker than a tile, and no channel passes the lamp's own
    expect(luma(col(x0 + 4, sill))).toBeLessThan(luma(col(x0 + 3, sill)) * 0.7);
    for (let i = 0; i < g.length; i += 4) for (let c = 0; c < 3; c++) expect(g[i + c]).toBeLessThanOrEqual(lamp[c]!);
  });

  it('a dark room by lamp light is brown and not olive, keeps its things apart, and goes darker toward the lintel', () => {
    // a room as dark as Maru's: boards of 60 and 40, a coat of 30 on the wall
    const data = new Uint8ClampedArray(OW * OH * 4);
    for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) data.set(y < 11 ? (x < 5 ? [32, 30, 26, 255] : [62, 44, 30, 255]) : y % 3 === 0 ? [40, 28, 20, 255] : [96, 66, 42, 255], (y * OW + x) * 4);
    const g = glowFrame(W, H, LEAF_FRAMES, lamp, 'l', { w: OW, h: OH, data, wall: 11 });
    const col = (x: number, y: number) => [g[(y * W + x) * 4]!, g[(y * W + x) * 4 + 1]!, g[(y * W + x) * 4 + 2]!] as const;
    // green against red: the lamp alone, made darker, keeps 0.81 at every depth, which reads as olive; the bars' brown is 0.68
    const greenest = (c: readonly number[]) => c[1]! / c[0]!;
    for (let x = x0; x < W; x++) expect(greenest(col(x, 9))).toBeLessThan(0.78);
    expect(luma(col(x0 + 7, 9))).toBeGreaterThan(luma(col(x0 + 2, 9)) * 1.1);
    expect(luma(col(x0 + 7, 1))).toBeLessThan(luma(col(x0 + 7, 10)) * 0.7);
  });

  it('a pale board under the lintel is dimmed to brown, and keeps the brightness it is dimmed to', () => {
    const l = (c: readonly number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
    // the pale colour only made darker, as it was: olive
    expect(lamp[1] / lamp[0]).toBeGreaterThan(0.8);
    const c = lampDim(lamp, 0.5, lamp);
    expect(c[1] / c[0]).toBeLessThan(0.72);
    for (const k of [0.3, 0.5, 0.7, 0.9, 1]) expect(l(lampDim(lamp, k, lamp))).toBeCloseTo(l(lamp) * k, 4);
  });

  it('is whole numbers in range for every box', () => {
    for (const [w, h] of [[20, 31], [14, 22], [26, 40]] as const) {
      const r = fitRoom(room, openingCols(w), openingRows(h));
      for (let f = 1; f <= LEAF_FRAMES; f++) {
        for (const v of glowFrame(w, h, f, lamp, 'l', r)) expect(Number.isInteger(v) && v >= 0 && v <= 255).toBe(true);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const v of insideAt([20, 20, 22], x, y, w, h, 'l', r)) expect(Number.isInteger(v) && v >= 0 && v <= 255).toBe(true);
      }
    }
  });
});

describe('the baked rooms', () => {
  it('the open door shows the floor the rooms inside have', async () => {
    const { readFileSync } = await import('node:fs');
    const room = readFileSync(new URL('../src/scenes/room.ts', import.meta.url), 'utf8');
    const floors = new Set([...room.matchAll(/'tiles\/([a-z]+)[_0-9]*'/g)].map((m) => m[1]));
    expect([...floors]).toEqual(['planks']);
    expect(DOOR_FLOOR).toBe('boards');
  });

  it('every finished house shows its own room behind its door: the floor and the wall of its painting at the door`s column', async () => {
    const { houseView, roomPicture } = await import('../src/door-room');
    const { HOUSES } = await import('../src/room-house');
    const { readPng } = await import('../../tools/src/pngcache');
    const mean = (d: Uint8Array | Uint8ClampedArray, wide: number, x: number, y: number, w: number, h: number) => {
      const sum = [0, 0, 0];
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) for (let k = 0; k < 3; k++) sum[k]! += d[(j * wide + i) * 4 + k]!;
      return sum.map((v) => v / (w * h));
    };
    const apart = (a: number[], b: number[]) => Math.max(...a.map((v, k) => Math.abs(v - b[k]!)));
    for (const h of Object.values(HOUSES)) {
      const view = houseView(h.outside.piece)!;
      expect([view.w, view.h], h.sheet).toEqual([15, 29]);
      const at = join(__dirname, '../painted/rooms', h.sheet);
      const data = JSON.parse(readFileSync(`${at}.json`, 'utf8')) as { room: number[]; inside: number[] };
      const png = readPng(`${at}.png`);
      const col = data.room[0]! + data.inside[0]! + h.door * 32 + 2;
      const floorTop = data.room[1]! + data.inside[1]! + h.wall * 32;
      const floor = mean(png.data, png.width, col, floorTop, 28, 24);
      const seen = (p: RoomPicture) => mean(p.data, p.w, 0, p.wall + 1, p.w, p.h - p.wall - 1);
      expect(apart(seen(view), floor), h.sheet).toBeLessThan(12);
      // the drawn boards shown there until 23.12 fail it
      expect(apart(seen(roomPicture('boards')), floor)).toBeGreaterThan(12);
      // the boards run across: a row keeps its tone, and the rows differ from each other
      const luma = (x: number, y: number) => 0.3 * view.data[(y * 15 + x) * 4]! + 0.59 * view.data[(y * 15 + x) * 4 + 1]! + 0.11 * view.data[(y * 15 + x) * 4 + 2]!;
      const spread = (v: number[]) => Math.sqrt(v.reduce((s, q) => s + (q - v.reduce((a, b) => a + b) / v.length) ** 2, 0) / v.length);
      const rows = Array.from({ length: 29 - view.wall }, (_, r) => Array.from({ length: 15 }, (_, x) => luma(x, view.wall + r)));
      const across = rows.reduce((s, r) => s + spread(r), 0) / rows.length;
      expect(spread(rows.map((r) => r.reduce((a, b) => a + b) / 15))).toBeGreaterThan(across);
    }
    expect(houseView('no such piece')).toBeUndefined();
  });

  it('each floor kind has a picture of the opening`s size, opaque, in few colours, with a darker skirting row under a lighter wall', async () => {
    const { roomPicture } = await import('../src/door-room');
    for (const kind of ['tiles', 'boards'] as const) {
      const p = roomPicture(kind);
      expect([p.w, p.h]).toEqual([15, 29]);
      const seen = new Set<string>();
      for (let i = 0; i < p.data.length; i += 4) {
        expect(p.data[i + 3]).toBe(255);
        seen.add(`${p.data[i]},${p.data[i + 1]},${p.data[i + 2]}`);
      }
      expect(seen.size).toBeLessThanOrEqual(30);
      const row = (y: number) => {
        let l = 0;
        for (let x = 0; x < p.w; x++) l += 0.3 * p.data[(y * p.w + x) * 4]! + 0.59 * p.data[(y * p.w + x) * 4 + 1]! + 0.11 * p.data[(y * p.w + x) * 4 + 2]!;
        return l / p.w;
      };
      // the wall is one plaster tone (the ramps rule: a thing placed in a place keeps to its ramps): above the skirting every row has the same plaster colour but a band of at most
      // 8 rows, the shelf with its jars; the rest of the wall is that one colour
      const at = (x: number, y: number) => `${p.data[(y * p.w + x) * 4]},${p.data[(y * p.w + x) * 4 + 1]},${p.data[(y * p.w + x) * 4 + 2]}`;
      const plaster = at(7, p.wall - 5);
      const rows: number[] = [];
      for (let y = 0; y < p.wall - 2; y++) {
        let off = 0;
        for (let x = 0; x < p.w; x++) if (at(x, y) !== plaster) off++;
        if (off > 0) rows.push(y);
      }
      expect(rows.length).toBeLessThanOrEqual(8);
      expect(rows[rows.length - 1]! - rows[0]! + 1).toBe(rows.length);
      // the plaster fills most of the wall's rows above the skirting, and a row in the middle of it is plaster all the way across
      let same = 0;
      for (let y = 0; y < p.wall - 2; y++) for (let x = 0; x < p.w; x++) if (at(x, y) === plaster) same++;
      expect(same / ((p.wall - 2) * p.w)).toBeGreaterThan(0.55);
      // the shelf is whole inside the opening: no wood or jar touches either edge (the edge columns are plaster, or its one second shade where the shelf's shadow falls: light, never the shelf's dark)
      const lumaAt = (x: number, y: number) => 0.3 * p.data[(y * p.w + x) * 4]! + 0.59 * p.data[(y * p.w + x) * 4 + 1]! + 0.11 * p.data[(y * p.w + x) * 4 + 2]!;
      for (let y = 0; y < p.wall - 2; y++) {
        expect(lumaAt(0, y)).toBeGreaterThan(150);
        expect(lumaAt(p.w - 1, y)).toBeGreaterThan(150);
      }
      expect(row(p.wall - 1)).toBeLessThan(row(p.wall - 4));
      // the floor is more than half the opening
      expect((p.h - p.wall) / p.h).toBeGreaterThan(0.55);
      expect(roomPicture(kind)).toBe(p);
    }
  });
});

// the four houses' feet in scene px (scene.json, valley-v1), as the painted land lays them
const FOOT: Record<string, { fx: number; fy: number }> = {
  '6d8881128304': { fx: 816, fy: 100 },
  '6ea03173f25e': { fx: 1576, fy: 162 },
  b57970513831: { fx: 1438, fy: 58 },
  c5cffaa0109c: { fx: 1155, fy: 91 },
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
    // the plate lies one tile in from the map's corner (16 world px, and lower by the rows that wait for their paint); Pell's slot is (18, 6), the tile above the step her door is drawn at (18, 7)
    const out = closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16 * (1 + PAINTED_TOP_ROWS)], [[18, 6]]);
    const rooms = out.filter((d) => d.room);
    expect(rooms.map((d) => d.house)).toEqual(['c5cffaa0109c']);
    expect(rooms[0]!.tile).toEqual([18, 6]);
    // with Maru's house door (13, 6) listed beside Pell's, his drawn door answers to it too, and the other two houses stay shut
    const both = closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16 * (1 + PAINTED_TOP_ROWS)], [[18, 6], [13, 6]]).filter((d) => d.room);
    expect(both.map((d) => d.house).sort()).toEqual(['6d8881128304', 'c5cffaa0109c']);
    expect(both.find((d) => d.house === '6d8881128304')!.tile).toEqual([13, 6]);
    // a room with no door drawn within a tile marks none
    expect(closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16 * (1 + PAINTED_TOP_ROWS)], [[3, 20]]).some((d) => d.room)).toBe(false);
  });
});

describe("a room's way in stands where its house's door stands outside", () => {
  /** the front wall of each house that has a room, its posts' outer edges in the piece's own px, read off the painting; a repainted house gets a new piece id and is measured again */
  const FRONT: Record<string, [number, number]> = {
    '6d8881128304': [4, 78], // Maru's house
    c5cffaa0109c: [4, 84], // Pell's shop
  };
  const file = JSON.parse(readFileSync(join(__dirname, '../painted/valley-v1.openings.json'), 'utf8')) as { openings: NonNullable<Parameters<typeof closedDoors>[0]> };
  /** the share of the room's width its way in stands at, for a column */
  const inside = (col: number) => (col + 0.5) / COLS;
  const agrees = (col: number, outside: number) => Math.abs(inside(col) - outside) <= 0.5 / COLS;

  it('every room of the valley agrees with its house, to within half a tile', () => {
    const bundle = loadBundle();
    const objects = Object.keys(file.openings).map((id, i) => ({ i, ...(FOOT[id] ?? { fx: 4000, fy: 800 }), id }));
    const seen: string[] = [];
    for (const [id, npc] of Object.entries(bundle.npcs)) {
      const look = npc.home ? 'home' : bundle.shops[npc.shop ?? '']?.interior;
      if (!look) continue;
      const slot = bundle.map.slots.find((s) => s.id === npc.place.slot);
      const tile = npc.home?.door ?? (slot && ([slot.x, slot.y] as const));
      const door = tile && closedDoors(file.openings, (i) => objects[i]?.id, objects, [16, 16 * (1 + PAINTED_TOP_ROWS)], [tile]).find((d) => d.room);
      if (!door) continue; // no house is painted there: nothing outside to agree with
      const front = FRONT[door.house];
      expect(front, `${id}: measure the front wall of its house, piece ${door.house}`).toBeDefined();
      const outside = ((door.box[0] + door.box[2]) / 2 - front![0]) / (front![1] - front![0]);
      // the painted house of this character is held to its own door by room-house.test.ts; here stands the plain room it falls back to
      const col = ROOM_DOORS[look as keyof typeof ROOM_DOORS];
      expect(col, `${id}: the look "${look}" has no way in written in ROOM_DOORS`).toBeDefined();
      expect(agrees(col, outside), `${id}: the way in is at ${Math.round(inside(col) * 100)}% inside and the door at ${Math.round(outside * 100)}% outside`).toBe(true);
      seen.push(id);
    }
    // the two houses with a room today were measured; a later one is measured the same way
    expect(seen).toEqual(expect.arrayContaining(['core/elder', 'core/trader']));
  });

  it("refuses the shop as it was, its way in at the middle and Pell's door at a third", () => {
    expect(agrees(3, 27 / 80)).toBe(false);
    expect(agrees(2, 27 / 80)).toBe(true);
  });
});
