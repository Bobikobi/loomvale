/**
 * The den's mound is found by the grass under the name the painted land draws it by. On 2026-12-23 its stones were recoloured, so it was drawn from a copy with another key; the grass knew only the
 * kit's key and laid no foot. The name here is asked of `PaintedBark.skin` itself, so the next change of name fails this test and not the picture.
 */
import { expect, test, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const { loadBundle } = await import('../../tools/test/helpers/world');
const { app } = await import('../src/app');
const { PaintedBark } = await import('../src/painted-bark');
const { PaintedBlades } = await import('../src/painted-blades');
const { readBarkSet } = await import('../src/painted-bark-core');
const raw = (await import('../src/painted-bark.json')).default as unknown as Record<string, Parameters<typeof readBarkSet>[0]>;

const DEN = 'core/base-kit:props/wolf_den';

/** The things the grass finds a foot for, of one sprite drawn from `key` in the middle of the view. */
function footOf(key: string): readonly (readonly [number, number, number])[] | undefined {
  const w = 80;
  const h = 48;
  const box = { x: 10, y: 10, width: 20, height: 12, right: 30, bottom: 22 };
  const mound = { active: true, visible: true, alpha: 1, depth: 22, texture: { key }, frame: {}, flipX: false, getBounds: () => box };
  const logFeet = new Map<object, readonly (readonly [number, number, number])[]>();
  const grass = Object.assign(Object.create(PaintedBlades.prototype) as Record<string, unknown> & { placed(): void }, {
    world: { cameras: { main: { worldView: { x: 0, y: 0, right: 100, bottom: 100 } } }, children: { list: [mound] } },
    keeps: [], art: 4, x: 0, y: 0, box, on: true, logFeet, seats: new Map(), logBlades: new Map(), occ: [], occV: 0, edgeOf: new Map(), occOf: new Map(), placedOf: () => null, seat: () => undefined, stand_log: () => undefined, lying: () => false,
    maskOf: () => ({ w, h, d: new Uint8Array(w * h).fill(1) }),
  });
  grass.placed();
  return logFeet.get(mound);
}

test('the mound the land draws, under the name the land gives it, has a foot for the grass', () => {
  app.bundle = loadBundle();
  const land = new PaintedBark({ exists: () => true } as never, readBarkSet(raw['valley-v1']!));
  const drawn = land.skin(DEN, 184, 432);
  for (const key of [drawn, DEN]) {
    const feet = footOf(key);
    expect(feet, `${key} has no foot in the grass`).toBeDefined();
    expect(feet!.some(([, y]) => y === Infinity)).toBe(true);
    expect(feet!.some(([, y]) => y !== Infinity)).toBe(true);
  }
});
