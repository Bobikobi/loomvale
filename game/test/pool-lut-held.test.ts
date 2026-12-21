/**
 * The caster colour tables are made again only when their light's gain changes (speed mend, track #1204): a steady piece's lights hold still, so each frame no longer makes a table
 * for every light twice. The proof switch makes each kept table again and compares it.
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

type Held = { g0: number; g1: number; g2: number; lut: Uint8Array }[];
type Pool = { counters: Record<string, number>; verifyKeep: boolean; lutsFor(held: Held, gains: readonly (readonly number[])[]): Uint8Array[] };

function pool(verify = false): Pool {
  const p = Object.create(PaintedPool.prototype) as Pool;
  p.counters = { lutMade: 0, lutKept: 0, lutChecked: 0, lutWrong: 0 };
  p.verifyKeep = verify;
  return p;
}

describe('lutsFor keeps a table while its light\'s gain is the same', () => {
  it('makes the tables once for gains that hold, and again for the one that moves', () => {
    const p = pool(true);
    const held: Held = [];
    const a = p.lutsFor(held, [[0.4, 0.3, 0.2], [0.9, 0.8, 0.7]]);
    const b = p.lutsFor(held, [[0.4, 0.3, 0.2], [0.9, 0.8, 0.7]]);
    expect(b[0]).toBe(a[0]);
    expect(b[1]).toBe(a[1]);
    expect(p.counters).toMatchObject({ lutMade: 2, lutKept: 2, lutChecked: 2, lutWrong: 0 });
    const c = p.lutsFor(held, [[0.4, 0.3, 0.2], [0.9, 0.8, 0.75]]);
    expect(c[0]).toBe(a[0]);
    expect(c[1]).not.toBe(a[1]);
    expect(p.counters).toMatchObject({ lutMade: 3, lutKept: 3, lutWrong: 0 });
  });

  it('lets go of a light that is gone', () => {
    const p = pool();
    const held: Held = [];
    p.lutsFor(held, [[0.4, 0.3, 0.2], [0.9, 0.8, 0.7]]);
    p.lutsFor(held, [[0.4, 0.3, 0.2]]);
    expect(held).toHaveLength(1);
  });
});
