import { describe, expect, it } from 'vitest';
import { EARTH_REACH, FIELD_MARGIN, LINE_SIZE, REACH, edgeField, edgeGrass, lineSize, packChunk, plantsOf, shadeReads, unitShade, unpackChunk, type EdgeReads } from '../src/painted-grass-edge';
import { CHUNK, SLOT, bareMask, chunkThreads, footColour, shapes, type Patch } from '../src/painted-threads-core';

/** a flat green ground over a rectangle, with a little light and dark in it */
const green = (x: number, y: number, w: number, h: number): Patch => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([70, 100 + (i % 5) * 4, 36, 255], i * 4);
  return { x, y, w, h, data };
};
const patch = green(-FIELD_MARGIN, -FIELD_MARGIN, CHUNK.w + 2 * FIELD_MARGIN, CHUNK.h + 2 * FIELD_MARGIN);
const solid = bareMask(patch);
const bare = (x: number, y: number): boolean => solid[(y - patch.y) * patch.w + (x - patch.x)] === 1;
const none = (): boolean => false;
/** meadow west of the column `line`, not east of it */
const westOf = (line: number) => (x: number): boolean => x < line;

const grass = (meadow: EdgeReads['meadow'], plant: EdgeReads['plant'] = none) => {
  const body = chunkThreads(0, 0, { meadow, bare, colour: (x, y) => footColour(patch, x, y) });
  return { body, ...edgeGrass(0, 0, body, { meadow, bare, plant, patch }) };
};

describe('the grass goes into the ground', () => {
  it('makes a blade smaller on the painted line and leaves it whole well inside', () => {
    const f = edgeField(westOf(64), -FIELD_MARGIN, -FIELD_MARGIN, patch.w, patch.h);
    expect(lineSize(f, 0, 40)).toBeCloseTo(1, 5);
    const near = [...Array(40).keys()].map((y) => lineSize(f, 63, y));
    expect(Math.min(...near)).toBeGreaterThanOrEqual(LINE_SIZE);
    expect(Math.min(...near)).toBeLessThan(0.95);
  });

  it('stands sprouts past the line, thinner the farther out, and none past their reach', () => {
    const line = 40;
    const { threads } = grass(westOf(line));
    const out = threads.filter((t) => t.x >= line);
    expect(out.length).toBeGreaterThan(10);
    expect(Math.max(...out.map((t) => t.x - line))).toBeLessThanOrEqual(REACH * 1.25 + 2);
    const near = out.filter((t) => t.x - line < REACH / 2).length;
    expect(near).toBeGreaterThan(out.length - near);
    expect(threads.length).toBeLessThanOrEqual(SLOT);
    expect(EARTH_REACH).toBeLessThan(REACH);
  });

  it('gives a chunk all inside the meadow its blades as they were, each with a mark, and the same chunk twice the same', () => {
    const a = grass(() => true);
    expect(a.threads).toHaveLength(a.body.length);
    expect(a.marks).toHaveLength(a.body.length);
    expect(grass(() => true).threads).toEqual(a.threads);
  });

  it('grows nothing where there is no meadow, and nothing in a painted plant', () => {
    expect(grass(() => false).threads).toEqual([]);
    const plant = plantsOf([
      { class_: 'leafy', cx: 64, cy: 48, w: 60, h: 40 },
      { class_: 'heather bed', cx: 20, cy: 20, w: 30, h: 30 },
    ]);
    expect(plant(64, 48)).toBe(true);
    expect(plant(20, 20)).toBe(false);
    expect(grass(() => true, plant).threads.every((t) => !plant(t.x, t.y))).toBe(true);
  });

  it('draws a sprout with a shape of the atlas', () => {
    const { threads } = grass(westOf(40));
    for (const t of threads) expect(shapes().list[t.shape]!.px.length).toBeGreaterThan(0);
  });

  it('darkens the ground under the blades and leaves the ground far from them', () => {
    const read = shadeReads(0, 0, 192, 96);
    const ground = green(read.x, read.y, read.w, read.h);
    const steps = unitShade(0, 0, 192, 96, ground, westOf(64), none, none);
    let step = steps.next();
    while (!step.done) step = steps.next();
    const { shade, chunks } = step.value;
    // the chunk the worker sends is the chunk the thread grass would make
    const first = chunks.find((c) => c.i === 0 && c.j === 0)!;
    expect(unpackChunk(first).map((t) => [t.x, t.y, t.h, t.shape])).toEqual(unpackChunk(packChunk(0, 0, grass(westOf(64)).threads)).map((t) => [t.x, t.y, t.h, t.shape]));
    const dark = (x0: number, x1: number): number => shade.filter((v, i) => v > 0 && i % 192 >= x0 && i % 192 < x1).length;
    expect(dark(0, 48)).toBeGreaterThan(100);
    expect(dark(64 + REACH + 16, 192)).toBe(0);
  });
});
