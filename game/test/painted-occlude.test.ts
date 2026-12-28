import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OccIndex, coversPixel, footDepth, footingRow, rowsAbove, stripCover, stripDepth, stripsOf, type Footings, type Occluders } from '../src/painted-occlude';
import { type CasterRaster, coverCaster } from '../src/pool-casters';

// a wall face on land art rows 100..150 (foot 150), columns 20..259: one strip, and the plate's pixels at (100, 130) and above its top at (100, 90) are the cases
const wall: Occluders = { format: 1, scene: 't', rects: [[20, 100, 240, 51, 150]] };

describe('a wall covers what stands behind it and nothing in front', () => {
  it('draws a figure whose foot is behind the wall under the wall\'s pixels', () => {
    expect(coversPixel(wall.rects, 100, 130, 120)).toBe(true);
  });
  it('draws a figure whose foot is in front of the wall over it', () => {
    expect(coversPixel(wall.rects, 100, 130, 160)).toBe(false);
  });
  it('leaves a crown above the wall\'s top visible: no strip has a pixel there', () => {
    expect(coversPixel(wall.rects, 100, 90, 120)).toBe(false);
    expect(coversPixel(wall.rects, 100, 99, 120)).toBe(false);
  });
  it('lets an actor whose foot is on the strip\'s own row stand in front of it', () => {
    expect(stripDepth(0, 150, 4)).toBeLessThan(footDepth(0, 150, 4));
    expect(coversPixel(wall.rects, 100, 130, 150)).toBe(false);
    expect(coversPixel(wall.rects, 100, 130, 149)).toBe(true);
  });
  it('the old tile: a dead tree whose foot (land art row 128) is behind a wall top whose ground is row 160 is covered where the wall is', () => {
    // the town gate, tile (27, 2): the thin wall top beside the tree stands a face height (43) below each row; row 117 stands on 160
    const gate: Occluders = { format: 1, scene: 't', rects: [[1650, 100, 12, 30, 160]] };
    expect(coversPixel(gate.rects, 1655, 117, 128)).toBe(true);
  });
});

describe('a unit owns the strips whose top left corner is inside it', () => {
  it('splits the list by unit', () => {
    const d: Occluders = { format: 1, scene: 't', rects: [[10, 10, 5, 5, 20], [1300, 10, 5, 5, 20], [10, 900, 5, 5, 920]] };
    expect(stripsOf(d, { x: 0, y: 0, w: 1280, h: 896 })).toEqual([[10, 10, 5, 5, 20]]);
    expect(stripsOf(d, { x: 1280, y: 0, w: 1203, h: 896 })).toEqual([[1300, 10, 5, 5, 20]]);
    expect(stripsOf(d, { x: 0, y: 896, w: 1280, h: 896 })).toEqual([[10, 900, 5, 5, 920]]);
  });
});

describe('an actor asks for the strips over its box', () => {
  const units = [{ x: 0, y: 0, w: 1280, h: 896 }, { x: 1280, y: 0, w: 1203, h: 896 }];
  const idx = new OccIndex({ format: 1, scene: 't', rects: [[20, 100, 240, 51, 150], [1300, 100, 40, 40, 140]] }, units);
  const ask = (l: number, t: number, r: number, b: number, footRow: number): number[] => {
    const out = new Set<number>();
    idx.query(l, t, r, b, footDepth(0, footRow, 4), 4, out);
    return [...out].sort();
  };
  it('gets the wall whose foot is below its own and whose pixels lie under its box', () => {
    expect(ask(90, 60, 140, 130, 120)).toEqual([0]);
  });
  it('gets nothing from a wall it stands in front of, or on the foot row of', () => {
    expect(ask(90, 60, 140, 130, 160)).toEqual([]);
    expect(ask(90, 60, 140, 130, 150)).toEqual([]);
  });
  it('gets nothing from a wall its box does not touch, and nothing for a crown above the wall', () => {
    expect(ask(400, 60, 450, 130, 120)).toEqual([]);
    expect(ask(90, 40, 140, 99, 60)).toEqual([]);
  });
  it('finds a rectangle across a cell border and in the second unit, and names the unit that owns it', () => {
    expect(ask(1310, 90, 1330, 120, 100)).toEqual([1]);
    expect(idx.unitOf(1)).toBe(units[1]);
    expect(idx.unitOf(0)).toBe(units[0]);
  });
  it('a box with no wall near it asks for no strip at all: the frame draws none', () => {
    expect(ask(600, 600, 650, 650, 640)).toEqual([]);
  });
});

describe('a footing: the figure behind a wall\'s ragged base is not drawn from its row down', () => {
  const data: Footings = { format: 1, scene: 't', cuts: [{ x: [848, 920], foot: 283, row: 282 }] };
  it('cuts on the stretch\'s columns, ends included, with the foot on its row or behind it', () => {
    expect(footingRow(data, 848, 283)).toBe(282);
    expect(footingRow(data, 920, 250)).toBe(282);
  });
  it('draws her whole beside the stretch and in front of the wall', () => {
    expect(footingRow(data, 847, 283)).toBeUndefined();
    expect(footingRow(data, 921, 283)).toBeUndefined();
    expect(footingRow(data, 864, 284)).toBeUndefined();
  });
  it('counts the frame\'s rows above the cut, never less than none nor more than the frame', () => {
    expect(rowsAbove(190, 1, 128, 282)).toBe(92);
    expect(rowsAbove(191, 1, 128, 282)).toBe(91);
    expect(rowsAbove(300, 1, 128, 282)).toBe(0);
    expect(rowsAbove(100, 1, 128, 282)).toBe(128);
  });
  it('the committed footings of the valley are read whole', () => {
    const file = JSON.parse(readFileSync(join(__dirname, '..', 'painted', 'valley-v1.footings.json'), 'utf8')) as Footings;
    expect(file.format).toBe(1);
    expect(footingRow(file, 864, 283)).toBe(282);
  });
});

describe('a wall before a lit body keeps its own light', () => {
  // a body of 20 x 60 art px at land (100, 80), its lower 30 rows behind a wall whose top is at row 110, with a gap in the wall's pixels at its columns 105 to 109
  const rect = [90, 110, 40, 40, 150] as const;
  const alpha = Uint8Array.from({ length: 40 * 40 }, (_, k) => { const x = 90 + (k % 40); return x >= 105 && x < 110 ? 0 : 255; });
  const origin = [32, 48] as const;
  it('the body loses exactly the wall\'s opaque pixels, wherever the wall\'s map unit begins', () => {
    const body = { x: 100, y: 80, w: 20, h: 60, mask: new Uint8Array(20 * 60).fill(1) } as unknown as CasterRaster;
    const cover = stripCover(7, rect, alpha, origin[0], origin[1], 4);
    expect(coverCaster(body, [cover], 4, origin[0], origin[1])).toBe(30 * 15);
    const at = (x: number, y: number): number => body.mask[(y - 80) * 20 + (x - 100)]!;
    expect([at(100, 109), at(100, 110), at(105, 110), at(109, 139), at(110, 139)]).toEqual([1, 0, 1, 1, 0]);
  });
  it('names each rectangle by its own number, so a new wall before the body is a new cover', () => {
    expect(stripCover(7, rect, alpha, 0, 0, 4).key).not.toBe(stripCover(8, rect, alpha, 0, 0, 4).key);
  });
});
