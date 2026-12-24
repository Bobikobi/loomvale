import { describe, expect, it } from 'vitest';
import { FRONT_CLEAR, kindAt, onSteps, parseGround, restOn, waterAt, type WaterMask } from '../src/painted-kinds';
import { readFileSync } from 'node:fs';

const ground = parseGround({ format: 1, scene: 'x', cell: 64, rows: ['gse', 'wgg'] }, 'x')!;
const water: WaterMask = { w: 4, h: 2, scale: 4, alpha: Uint8Array.from([0, 255, 255, 0, 0, 0, 255, 0]) };

describe('the ground under a landing', () => {
  it('reads the letter of the cell: stone rings, earth dimples, grass drops', () => {
    expect(kindAt(ground, undefined, 10, 10)).toBe('drop');
    expect(kindAt(ground, undefined, 70, 10)).toBe('ring');
    expect(kindAt(ground, undefined, 130, 10)).toBe('dimple');
  });
  it('water comes from the mask first, wherever the cell list says otherwise', () => {
    expect(waterAt(water, 5, 1)).toBe(true);
    expect(waterAt(water, 1, 1)).toBe(false);
    expect(kindAt(ground, water, 5, 1)).toBe('ripple');
    expect(kindAt(ground, water, 70, 1)).toBe('ring');
  });
  it('with a mask read, a cell the list calls water is dry unless the mask says wet; with none, the list answers', () => {
    expect(kindAt(ground, water, 2, 70)).toBe('drop');
    expect(kindAt(ground, undefined, 2, 70)).toBe('ripple');
  });
  it('is silent off the land and with no data, so the caller falls back', () => {
    expect(kindAt(ground, undefined, -1, 5)).toBeUndefined();
    expect(kindAt(ground, undefined, 9999, 5)).toBeUndefined();
    expect(kindAt(undefined, undefined, 5, 5)).toBeUndefined();
    expect(kindAt(undefined, water, 5, 1)).toBe('ripple');
  });
  it('takes only this land\'s file in format 1', () => {
    expect(parseGround({ format: 1, scene: 'y', cell: 64, rows: ['g'] }, 'x')).toBeUndefined();
    expect(parseGround({ format: 2, scene: 'x', cell: 64, rows: ['g'] }, 'x')).toBeUndefined();
    expect(parseGround({ format: 1, scene: 'x', cell: 0, rows: ['g'] }, 'x')).toBeUndefined();
    expect(parseGround(null, 'x')).toBeUndefined();
  });
  it('the valley\'s file is a 39 x 28 grid of the four letters, with every kind in it', () => {
    const g = parseGround(JSON.parse(readFileSync(new URL('../painted/valley-v1.ground.json', import.meta.url), 'utf8')), 'valley-v1')!;
    expect(g.rows).toHaveLength(28);
    for (const row of g.rows) expect(row).toMatch(/^[gsew]{39}$/);
    const all = g.rows.join('');
    for (const k of 'gsew') expect(all).toContain(k);
  });
  it('a patch answers before the cells, and the water before the patch', () => {
    const g = parseGround({ format: 1, scene: 'x', cell: 64, rows: ['gg'], patches: [['s', 0, 0, 20, 20]] }, 'x')!;
    expect(kindAt(g, undefined, 10, 10)).toBe('ring');
    expect(kindAt(g, undefined, 20, 10)).toBe('drop');
    expect(kindAt(g, water, 5, 1)).toBe('ripple');
    expect(parseGround({ format: 1, scene: 'x', cell: 64, rows: ['gg'], patches: [['z', 0, 0, 20, 20]] }, 'x')).toBeUndefined();
    expect(parseGround({ format: 1, scene: 'x', cell: 64, rows: ['gg'], steps: [{ x: [0, 9], fronts: [[1]] }] }, 'x')).toBeUndefined();
    for (const bad of [{ steps: [{ x: [0, 9], fronts: [] }] }, { steps: [null] }, { steps: {} }, { patches: {} }, { patches: [null] }])
      expect(parseGround({ format: 1, scene: 'x', cell: 64, rows: ['gg'], ...bad }, 'x'), JSON.stringify(bad)).toBeUndefined();
  });
  it('no drop comes to rest on the front of a step or so near it that its mark would reach over the edge, on any of the valley\'s stairs; beside them and on the tops nothing moves', () => {
    const g = parseGround(JSON.parse(readFileSync(new URL('../painted/valley-v1.ground.json', import.meta.url), 'utf8')), 'valley-v1')!;
    expect(g.steps).toHaveLength(4);
    for (const s of g.steps!) {
      const [x0, x1] = s.x;
      const [top, foot] = [s.fronts[0]![0] - 9, s.fronts.at(-1)![1] + 9];
      for (let y = top; y < foot; y += 0.25) {
        const to = restOn(g.steps, (x0 + x1) / 2, y);
        expect(to).toBeGreaterThanOrEqual(y);
        for (const [a, b] of s.fronts) expect(to < a - FRONT_CLEAR + 1 || to >= b + FRONT_CLEAR - 1, `row ${y} rests on ${to}`).toBe(true);
        expect(restOn(g.steps, x0 - 1, y)).toBe(y);
        expect(restOn(g.steps, x1, y)).toBe(y);
      }
      expect(restOn(g.steps, x0, s.fronts[0]![0] - FRONT_CLEAR - 0.5)).toBe(s.fronts[0]![0] - FRONT_CLEAR - 0.5);
    }
    expect(restOn(undefined, 5, 7)).toBe(7);
  });
  it('a flight of steps holds its tops and its foot and nothing beside it', () => {
    const steps = [{ x: [10, 50] as [number, number], fronts: [[20, 24], [31, 35]] as [number, number][] }];
    expect([[30, 15], [30, 27], [30, 40]].map(([x, y]) => onSteps(steps, x!, y!))).toEqual([true, true, true]);
    expect([[9, 27], [50, 27], [30, 5], [30, 60]].map(([x, y]) => onSteps(steps, x!, y!))).toEqual([false, false, false, false]);
    expect(onSteps(undefined, 30, 27)).toBe(false);
  });
  it('the stone bridge is stone from end to end', () => {
    const g = parseGround(JSON.parse(readFileSync(new URL('../painted/valley-v1.ground.json', import.meta.url), 'utf8')), 'valley-v1')!;
    for (const [x, y] of [[360, 380], [480, 360], [610, 380], [580, 400]] as const) expect(kindAt(g, undefined, x, y)).toBe('ring');
  });
});
