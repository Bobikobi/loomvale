import { describe, expect, it } from 'vitest';
import { EARTH_REACH, FIELD_MARGIN, LINE_SIZE, REACH, chunkAway, chunkGrass, edgeField, edgeGrass, groundShade, lineSize, packChunk, plantsOf, shadeReads, unpackChunk, type EdgeReads, type Mark } from '../src/painted-grass-edge';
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
    const marks: Mark[] = [];
    for (let j = read.j[0]; j <= read.j[1]; j++) for (let i = read.i[0]; i <= read.i[1]; i++) marks.push(...chunkGrass(i, j, ground, { meadow: westOf(64), plant: none }, none).marks);
    const shade = groundShade(0, 0, 192, 96, ground, marks, westOf(64), none);
    const dark = (x0: number, x1: number): number => shade.filter((v, i) => v > 0 && i % 192 >= x0 && i % 192 < x1).length;
    expect(dark(0, 48)).toBeGreaterThan(100);
    expect(dark(64 + REACH + 16, 192)).toBe(0);
  });

  it('makes a chunk the same from a patch of its own and from a wider one, and packs it whole', () => {
    const place = (t: { x: number; y: number; h: number; shape: number }) => [t.x, t.y, t.h, t.shape];
    const speckled = (x: number, y: number, w: number, h: number): Patch => {
      const p = green(x, y, w, h);
      // light, dark and pebbles by their place in the land, so the two patches hold the same ground
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const pebble = ((x + i) >> 2) % 7 === 3 && ((y + j) >> 2) % 5 === 1;
          p.data.set(pebble ? [150, 150, 148] : [70, 100 + (((x + i + 3 * (y + j)) % 5) + 5) % 5 * 4, 36], (j * w + i) * 4);
        }
      }
      return p;
    };
    const F = FIELD_MARGIN;
    const own = chunkGrass(1, 1, speckled(CHUNK.w - F, CHUNK.h - F, CHUNK.w + 2 * F, CHUNK.h + 2 * F), { meadow: westOf(180), plant: none }, none);
    const wide = chunkGrass(1, 1, speckled(-F, -F, 3 * CHUNK.w + 2 * F, 3 * CHUNK.h + 2 * F), { meadow: westOf(180), plant: none }, none);
    expect(own.threads.length).toBeGreaterThan(50);
    expect(own).toEqual(wide);
    expect(unpackChunk(packChunk(1, 1, own.threads)).map(place)).toEqual(own.threads.map(place));
  });

  it('stands sprouts on path earth, and none on sand or on a wall', () => {
    const line = 40;
    const beside = (r: number, g: number, b: number, plant: EdgeReads['plant'] = none, light = 0): number => {
      const p = green(patch.x, patch.y, patch.w, patch.h);
      const data = p.data;
      for (let k = 0; k < p.w * p.h; k++) if ((k % p.w) + p.x >= line) data.set(light && k % light === 0 ? [240, 190, 98] : [r, g, b], k * 4);
      return chunkGrass(0, 0, p, { meadow: westOf(line), plant }, none).threads.filter((t) => t.x >= line).length;
    };
    // the valley's own colours: its path, its sand, a terrace's wall
    expect(beside(176, 125, 55)).toBeGreaterThan(5);
    expect(beside(250, 212, 129)).toBe(0);
    // the heath's pale path: a light px in every eight
    expect(beside(186, 140, 75, none, 8)).toBeGreaterThan(5);
    expect(beside(157, 126, 84)).toBe(0);
    // green ground with a wall's picture over it
    expect(beside(70, 100, 36)).toBeGreaterThan(5);
    expect(beside(70, 100, 36, (x) => x >= line)).toBe(0);
  });

  it('counts how far a chunk is from her, from its middle', () => {
    expect(chunkAway(0, 0, CHUNK.w / 2, CHUNK.h / 2)).toBe(0);
    expect(chunkAway(2, 0, CHUNK.w / 2, CHUNK.h / 2)).toBe(2 * CHUNK.w);
  });
});
