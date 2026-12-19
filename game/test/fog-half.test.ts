/** The half-size fog's box (fog-half.ts): whole art px, the view with its spare inside it, one size wherever the camera stands. */
import { describe, expect, it, vi } from 'vitest';
import { HALF_FOG_SPARE, halfFogBox } from '../src/fog-half';

vi.mock('phaser', () => ({ Textures: { FilterMode: { NEAREST: 1 } } }));

describe('the half-size fog over a gliding view', () => {
  const ART = 4;
  it('keeps one even size, stands on whole art px and covers the view and its spare', () => {
    const sizes = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const view = { x: -7 + i * 0.137, y: 31 + i * 0.0625, width: 240, height: 135 };
      const b = halfFogBox(view, ART);
      sizes.add(`${b.w}x${b.h}`);
      expect(Number.isInteger(b.x * ART) && Number.isInteger(b.y * ART)).toBe(true);
      for (const [at, len, lo, size] of [[b.x, b.w, view.x, view.width], [b.y, b.h, view.y, view.height]] as const) {
        expect(at * ART).toBeLessThanOrEqual(lo * ART - HALF_FOG_SPARE);
        expect(at * ART + len).toBeGreaterThanOrEqual((lo + size) * ART + HALF_FOG_SPARE);
      }
    }
    expect([...sizes]).toEqual(['994x574']);
  });
  it('a view of a part of an art px is covered too', () => {
    const b = halfFogBox({ x: 0.1, y: 0, width: 213.4, height: 120.1 }, ART);
    expect(b.w % 2 + b.h % 2).toBe(0);
    expect(b.x * ART + b.w).toBeGreaterThanOrEqual(213.5 * ART + HALF_FOG_SPARE);
  });
});
