/** The streak the red eye leaves in the leap lies on a layer over the trees: what stands before the wolf hides it, as it hides the eye itself. */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import type { FoundCreature } from '../src/clips';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), baseOf: (o: { base: number }) => o.base }));

const FOUND = { key: 'core/base-kit:creatures/wolf_bite_left', w: 160, h: 128, anchor: [110, 91], view: 'left', flip: false } as unknown as FoundCreature;
const ROW = 203;

/** Plays the leap's way in at 30 frames a second and gives the stretches drawn in its last frame, and how often a point was asked about. */
function streak(over?: (x: number, y: number, ground: number, known?: boolean) => boolean, rate = 30): { lines: number[][]; asks: unknown[][] } {
  const asks: unknown[][] = [];
  app.painted = { baseMode: true, standsOver: (...a: [number, number, number, boolean?]) => { asks.push(a); return over?.(...a) ?? false; } } as unknown as typeof app.painted;
  let lines: number[][] = [];
  const trailGfx = { lineStyle: () => undefined, lineBetween: (...l: number[]) => { lines.push(l); } };
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, { trailGfx }) as unknown as {
    trailEye(h: object, found: FoundCreature, frame: number, x: number, y: number, now: number, row: number): void;
  };
  const h = { art: {}, spr: { base: 0.1866, depth: ROW - 9 } };
  // a frame of the sheet lasts 33 ms here; between two of them the body rides on
  const every = rate / 30;
  for (let i = 0; i <= 4 * every; i++) {
    lines = [];
    asks.length = 0;
    scene.trailEye(h, FOUND, 2 + Math.floor(i / every), 300 - (i / every) * 0.4, 200, 1000 + (i * 1000) / rate, ROW);
  }
  return { lines, asks };
}

afterEach(() => { app.painted = undefined as unknown as typeof app.painted; });

describe("the leap's streak behind what stands before the wolf", () => {
  test('on open ground it is drawn whole, and each point is asked about once a frame, by the wolf\'s row of this frame, with no read of a picture', () => {
    const { lines, asks } = streak();
    expect(lines).toHaveLength(4);
    expect(asks).toHaveLength(5);
    for (const [, , ground, known] of asks) expect([ground, known]).toEqual([ROW, true]);
  });

  test('a faster screen lays more points and asks hardly more: they go by the length of the streak', () => {
    const fast = streak(undefined, 144);
    expect(fast.lines.length).toBeGreaterThan(streak().lines.length);
    expect(fast.asks.length).toBeLessThanOrEqual(10);
    expect(fast.asks.length).toBeGreaterThan(4);
  });

  test('behind a tree none of it is drawn', () => {
    expect(streak(() => true).lines).toHaveLength(0);
  });

  test('half behind a trunk, only the open half is drawn', () => {
    const whole = streak().lines;
    const edge = (whole[1]![2]! + whole[2]![2]!) / 2;
    const { lines } = streak((x) => x < edge);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThan(whole.length);
    for (const [ax, , bx] of lines) expect(Math.min(ax!, bx!)).toBeGreaterThanOrEqual(edge);
  });
});
