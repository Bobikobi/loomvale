import { describe, expect, it } from 'vitest';
import { FIELD_SLACK, cellsOf, serves } from '../src/mist-field';
import { MIST, MIST_FIELD, MIST_REACH, fieldKept, mistFieldShader, mistShader } from '../src/mist-form';

const reads = (src: string): number => src.match(/texture2D\(/g)!.length;

describe('the mist\'s kept fields (public #1307)', () => {
  const field = mistFieldShader(256);
  const kept = mistShader(256, true);
  const full = mistShader(256, false);

  it('works the noise out once, in its own small pass: the mist over the view reads no noise', () => {
    expect(field.match(/= noiseN\(/g)).toHaveLength(9);
    expect(kept).not.toContain('noise');
    expect(kept).not.toContain('uDrift');
    expect(field).toContain('uniform vec2 uDrift');
    expect(full).toContain('uniform vec2 uDrift');
    // the heights, and the fields' one reader: called once over open ground, three times more over a tree
    expect(reads(kept)).toBe(2);
    expect(kept.match(/= fieldAt\(p\)|fieldAt\(vec2\(/g)).toHaveLength(4);
    expect(kept.indexOf('if (high > 0.0)')).toBeGreaterThan(kept.indexOf('= fieldAt(p)'));
  });

  it('works out the very field the full program does, and lays it the same way', () => {
    const noises = (src: string): string[] => [...src.matchAll(/float n3 = [\s\S]*?float raw = [^;]*;/g)].map((m) => m[0]);
    expect(noises(field)).toEqual(noises(full));
    expect(noises(full)).toHaveLength(3);
    const laid = (src: string): string[] => [...src.matchAll(/float f = [\s\S]*?a = b \+ a \* \(1\.0 - b\);/g)].map((m) => m[0]);
    expect(laid(kept)).toEqual(laid(full));
    expect(laid(kept)).toHaveLength(3);
  });

  it('a channel holds every spread that shows: under its foot there is no mist and no lighter tone', () => {
    for (const l of MIST.sheets) expect(MIST_FIELD.from).toBeLessThanOrEqual(l.cut + MIST.skirt[0] + 0.001);
    expect(MIST_FIELD.from).toBeLessThanOrEqual(MIST.shade[0]);
    // a thin skirt keeps 25 steps and more, so no bands
    expect(((MIST.skirt[1] - MIST.skirt[0]) * 255) / (MIST_FIELD.to - MIST_FIELD.from)).toBeGreaterThan(25);
  });

  it('its cells lie on the land: a step of the view moves the box by whole cells and never less than covers it', () => {
    const { cell } = MIST_FIELD;
    for (let k = 0; k < 40; k++) {
      const v = { x0: 311 + k * 0.37, y0: -9 + k * 1.13, x1: 311 + k * 0.37 + 960, y1: -9 + k * 1.13 + 540 };
      const c = cellsOf(v);
      expect(Math.abs(c.x % cell)).toBe(0);
      expect(Math.abs(c.y % cell)).toBe(0);
      // half a cell more than the view on every side, and the tallest tree's reach below it
      expect(c.x + cell / 2).toBeLessThanOrEqual(v.x0);
      expect(c.y + cell / 2).toBeLessThanOrEqual(v.y0);
      expect(c.x + (c.w - 0.5) * cell).toBeGreaterThanOrEqual(v.x1);
      expect(c.y + (c.h - 0.5) * cell).toBeGreaterThanOrEqual(v.y1 + MIST_REACH);
    }
    expect(MIST_REACH).toBe(153);
  });

  it('one target serves a walk, a shake and a closer view; only a larger window or a much smaller one makes another', () => {
    const need = (w: number, h: number, x = 0) => cellsOf({ x0: x, y0: x, x1: x + w, y1: x + h });
    const first = need(960, 540);
    const t = { w: first.w + FIELD_SLACK, h: first.h + FIELD_SLACK };
    for (let x = 0; x < 6; x += 0.21) expect(serves(t, need(960, 540, x))).toBe(true);
    expect(serves(t, need(990, 570))).toBe(true);
    expect(serves(t, need(640, 360))).toBe(true);
    expect(serves(t, need(1280, 720))).toBe(false);
    expect(serves(t, need(320, 180))).toBe(false);
  });

  it('a measure can bring the old way back', () => {
    expect(fieldKept(new Set())).toBe(true);
    expect(fieldKept(new Set(['fullmist']))).toBe(false);
  });
});
