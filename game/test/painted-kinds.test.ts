import { describe, expect, it } from 'vitest';
import { kindAt, parseGround, waterAt, type WaterMask } from '../src/painted-kinds';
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
});
