/** The night pool keeps made shadows up to a size in bytes, not a count: a tall tree's is over ten times a bush's (speed sweep). */
import { expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

type Made = { mask: Uint8Array; lying: boolean; sh: { x: number; y: number; w: number; h: number; s: Uint8Array } | undefined };
type Pool = { herShapes: Map<string, Made>; shapeBytes: number; keepShape(shape: string, made: Made): void };

const made = (mask: number, shade: number): Made => ({ mask: new Uint8Array(mask), lying: false, sh: shade ? { x: 0, y: 0, w: shade, h: 1, s: new Uint8Array(shade) } : undefined });
const held = (p: Pool) => [...p.herShapes.values()].reduce((n, e) => n + e.mask.length + (e.sh?.s.length ?? 0), 0);

it('holds as many as fit, lets the oldest go first, and counts what it holds', () => {
  const p = Object.assign(Object.create(PaintedPool.prototype) as Pool, { herShapes: new Map<string, Made>(), shapeBytes: 0 });
  const MB = 1024 * 1024;
  for (let i = 0; i < 3000; i++) p.keepShape(`small${i}`, made(1500, i % 9 ? 2500 : 0));
  expect(p.herShapes.size).toBe(3000);
  expect(p.shapeBytes).toBe(held(p));
  for (let i = 0; i < 20; i++) {
    p.keepShape(`large${i}`, made(MB / 2, MB / 2));
    expect(p.shapeBytes).toBeLessThanOrEqual(12 * MB);
  }
  expect(p.herShapes.has('small2999')).toBe(false);
  expect([...p.herShapes.keys()]).toEqual(Array.from({ length: 12 }, (_, i) => `large${i + 8}`));
  // the same shape made again takes its own place's bytes back, and no other's
  p.keepShape('large19', made(MB / 4, MB / 4));
  expect(p.herShapes.size).toBe(12);
  expect(p.shapeBytes).toBe(held(p));
});
