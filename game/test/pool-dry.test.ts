/**
 * The hollow night's levers (track #1204): with the pool's work on texels left out, every decision is the plain run's (which box, body, shadow and contact is made again, and when), so what the
 * night costs under them is the choice, the list, the keys and the outlines, and nothing it would not do with its texels drawn on the card.
 */
import { describe, expect, it, vi } from 'vitest';
import type { PaintedPool } from '../src/painted-pool';
import { rig } from './helpers/pool-rig';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

type Part = keyof PaintedPool['dry'];
type Counter = keyof PaintedPool['counters'];
const DECISIONS: Counter[] = ['redraw', 'fill', 'casters', 'steadyFill', 'steadyWait', 'herCast', 'herReuse', 'contactFill'];
const FRAMES = 40;

/** The walk under the levers `parts`: the counters after each frame, the largest canvas written, and what was stamped. */
function walk(parts: readonly Part[]) {
  const { pool, writes, frame } = rig((p) => {
    for (const k of parts) p.dry[k] = true;
  });
  const counts: Record<string, number>[] = [];
  let widest = 0;
  let stamps = 0;
  for (let i = 0; i < FRAMES; i++) {
    stamps += frame(i).length;
    for (const w of writes) widest = Math.max(widest, w.w, w.h);
    counts.push({ ...pool.counters });
  }
  return { counts, widest, stamps, pool };
}
const only = (c: readonly Record<string, number>[], keys: readonly Counter[]) => c.map((f) => Object.fromEntries(keys.map((k) => [k, f[k]])));

describe('the hollow night', () => {
  const plain = walk([]);

  it('the plain walk makes boxes, bodies, shadows and contacts again, and writes them', () => {
    const last = plain.counts.at(-1)!;
    for (const k of DECISIONS) expect(last[k], k).toBeGreaterThan(k === 'steadyWait' ? -1 : 5);
    expect(plain.widest).toBeGreaterThan(200);
    expect(plain.stamps).toBeGreaterThan(200);
  });

  it('keeps every decision with boxes, bodies, contacts and the laying left out, and writes no texels', () => {
    const dry = walk(['box', 'body', 'contact', 'lay']);
    expect(only(dry.counts, DECISIONS)).toEqual(only(plain.counts, DECISIONS));
    expect(dry.widest).toBeLessThanOrEqual(9);
    expect(dry.stamps).toBe(0);
  });

  it('keeps what is made and when with the shadows left out too', () => {
    const dry = walk(['box', 'body', 'shade', 'contact', 'lay']);
    const keys: Counter[] = ['casters', 'fill', 'herCast', 'herReuse', 'contactFill'];
    expect(only(dry.counts, keys)).toEqual(only(plain.counts, keys));
    expect(dry.widest).toBeLessThanOrEqual(9);
  });

  for (const part of ['box', 'body', 'contact', 'lay'] as const) {
    it(`keeps every decision with the one lever ${part}`, () => {
      expect(only(walk([part]).counts, DECISIONS)).toEqual(only(plain.counts, DECISIONS));
    });
  }

  it('is off unless asked for', () => {
    expect(plain.pool.dry).toEqual({ box: false, body: false, shade: false, contact: false, lay: false });
    expect(plain.pool.hollow).toBe(0);
  });
});
