/**
 * The covers of a lit body (world.ts coversOf) are listed for every body a light reaches, every frame: a cover that has not moved, turned or changed its frame is the same
 * cover as last time, so its key and record are kept and not made again for each body that stands behind it (speed mend, track #1204, the FPS plan's rank 1).
 */
import { describe, expect, it, vi } from 'vitest';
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
    coverMade: new WeakMap(),
    steadyOf: new WeakMap(),
    coverCounts: { calls: 0, made: 0, kept: 0, checked: 0, wrong: 0, relists: 0, scanned: 0, nearRead: 0, same: 0, sameKey: 0, listed: 0, tabled: 0, checkedNear: 0 },
    verifyCovers: true,
    gatherNo: 0,
    gatherRelists: 0,
    oldCovers: false,
    nearTab: { objs: [], x: [], y: [], n: 0, gather: -1, len: -1 },
    frameAlpha: { of: () => alpha },
    time: { now: 0 },
  });
  return w as unknown as { coversOf(p: unknown, pb: unknown): { key: string }[]; coverCounts: { calls: number; made: number; kept: number; checked: number; wrong: number; relists: number; scanned: number; tabled: number; checkedNear: number }; beginCovers(): void; oldCovers: boolean };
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
    const again = w.coversOf(body, rect);
    expect(a).toHaveLength(1);
    expect(b[0]).toBe(a[0]);
    expect(again[0]).toBe(a[0]);
    expect(w.coverCounts).toMatchObject({ calls: 3, made: 1, kept: 2, wrong: 0 });
    expect(w.coverCounts.checked).toBe(2);
  });

  it('makes it again when the cover moves', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bush]);
    const first = w.coversOf(body, rect)[0]!;
    bush.x = 25;
    const second = w.coversOf(body, rect)[0]!;
    expect(second).not.toBe(first);
    expect(second.key).not.toBe(first.key);
    expect(w.coverCounts).toMatchObject({ made: 2, kept: 0, wrong: 0 });
  });

  it('hands a steady piece the same copy of a cover record each frame, not a new one', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bush]) as unknown as { coversOf(p: unknown, pb: unknown): { key: string }[]; steadyCovers(c: { key: string }[]): { key: string }[] };
    const first = w.steadyCovers(w.coversOf(body, rect));
    const second = w.steadyCovers(w.coversOf(body, rect));
    expect(second[0]).toBe(first[0]);
    expect(first[0]!.key).toBe(w.coversOf(body, rect)[0]!.key);
  });
});


describe('the re-list of a body reads one table of the scene for the second and later bodies of a gather', () => {
  const rect = { x: 0, y: 0, right: 4000, bottom: 4000 };
  // a seeded scene: 300 images spread over 80 x 80 tiles, depths round the bodies', a few bodies among them
  function random(seed: number) {
    let s = seed;
    const r = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const things = Array.from({ length: 300 }, () => sprite(Math.round(r() * 80 * 16), Math.round(r() * 80 * 16), { depth: 1 + Math.round(r() * 12), displayWidth: 8 + Math.round(r() * 40), displayHeight: 8 + Math.round(r() * 40) }));
    const bodies = things.slice(0, 12).map((b) => Object.assign(b, { depth: 2 }));
    return { things, bodies };
  }
  const keysOf = (c: { key: string }[]): string => c.map((x) => x.key).join('|');

  it('gives every body the covers the scan gives, in the same order, and counts no difference as wrong', () => {
    for (const seed of [1, 7, 99]) {
      const { things, bodies } = random(seed);
      const fresh = scene(things);
      const old = scene(things);
      old.oldCovers = true;
      fresh.beginCovers = () => undefined;
      for (const b of bodies) expect(keysOf(fresh.coversOf(b, rect))).toBe(keysOf(old.coversOf(b, rect)));
      expect(fresh.coverCounts.tabled).toBe(bodies.length - 1);
      expect(fresh.coverCounts.wrong).toBe(0);
      expect(fresh.coverCounts.checkedNear).toBe(bodies.length - 1);
      // the table is read by every body but the first: the scene's list is scanned twice (the first body's scan, the table's make) and the proof's own scans are not counted
      expect(fresh.coverCounts.scanned).toBe(2 * things.length);
      expect(old.coverCounts.scanned).toBe(bodies.length * things.length);
    }
  });

  it('makes the table again when the scene gains a thing in the gather', () => {
    const { things, bodies } = random(5);
    const w = scene(things);
    w.coversOf(bodies[0], rect);
    w.coversOf(bodies[1], rect);
    const extra = sprite(bodies[2]!.x, bodies[2]!.y + 20, { depth: 9 });
    things.push(extra);
    const covers = w.coversOf(bodies[2], rect);
    expect(covers.length).toBeGreaterThan(0);
    expect(w.coverCounts.wrong).toBe(0);
    expect(w.coverCounts.scanned).toBe(2 * 300 + 301);
  });
});
