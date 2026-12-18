/**
 * The covers of a lit body (world.ts coversOf) are listed for every body a light reaches, every frame: a cover that has not moved, turned or changed its frame is the same
 * cover as last time, so its key and record are kept and not made again for each body that stands behind it (speed mend, track #1204, the FPS plan's rank 1).
 */
import { describe, expect, it, vi } from 'vitest';
import { CoverRows } from '../src/cover-rows';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

const frame = { name: '0', texture: { key: 'bush' } };
const alpha = { alpha: new Uint8Array(16), w: 4, h: 4 };

function sprite(x: number, y: number, extra: Record<string, unknown> = {}) {
  return { x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, depth: 5, visible: true, active: true, alpha: 1, blendMode: 0, rotation: 0, flipX: false, texture: { key: 'bush' }, frame, data: undefined, ...extra };
}

function scene(list: unknown[]) {
  const w = Object.create(WorldScene.prototype) as Record<string, unknown>;
  Object.assign(w, {
    children: { list },
    coverNear: new Map(),
    steadyOf: new WeakMap(),
    coverPass: 1,
    coverRows: new CoverRows<never>({ normalBlend: 0, airPrefix: 'air-', flameKey: 'flame', rectOf: () => undefined, cutOf: () => undefined, alphaOf: () => alpha }),
    time: { now: 0 },
  });
  return w as unknown as { coversOf(p: unknown, pb: unknown): { key: string }[]; coverPass: number; coverRows: { stat: { read: number; built: number; kept: number } } };
}

describe('coversOf keeps the record of a cover that is unchanged', () => {
  const rect = { x: 0, y: 0, right: 64, bottom: 64 };

  it('makes a cover once for the bodies that stand behind it, and keeps it while it does not move', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bodyB = sprite(30, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bodyB, bush]);
    const a = w.coversOf(body, rect);
    const b = w.coversOf(bodyB, rect);
    w.coverPass++;
    const again = w.coversOf(body, rect);
    expect(a).toHaveLength(1);
    expect(b[0]).toBe(a[0]);
    expect(again[0]).toBe(a[0]);
    // each sprite read once a pass (3 in the first, 2 in the next: the body asking is not read), the cover made once
    expect(w.coverRows.stat).toMatchObject({ read: 5, built: 1 });
  });

  it('makes it again when the cover moves', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bush]);
    const first = w.coversOf(body, rect)[0]!;
    bush.x = 25;
    w.coverPass++;
    const second = w.coversOf(body, rect)[0]!;
    expect(second).not.toBe(first);
    expect(second.key).not.toBe(first.key);
    expect(w.coverRows.stat).toMatchObject({ built: 2 });
  });

  it('hands a steady piece the same copy of a cover record each frame, not a new one', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bush]) as unknown as { coversOf(p: unknown, pb: unknown): { key: string }[]; steadyCovers(c: { key: string }[]): { key: string }[] };
    const first = w.steadyCovers(w.coversOf(body, rect));
    (w as unknown as { coverPass: number }).coverPass++;
    const second = w.steadyCovers(w.coversOf(body, rect));
    expect(second[0]).toBe(first[0]);
    expect(first[0]!.key).toBe(w.coversOf(body, rect)[0]!.key);
  });
});

