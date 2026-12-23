import { describe, expect, it, vi } from 'vitest';
import { PaintedThreads } from '../src/painted-threads';
import { CHUNK, shapes, type Thread } from '../src/painted-threads-core';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

/** the land's corner and the art px of a world px, as the valley has them */
const ART = 4;
const CORNER = 16;
const PIECE = 'painted:objects@3-1';
/** the depths painted-stand-draw.ts gives a piece's own sprite: under its rows, and sunk while the piece is seen through */
const LOW = CORNER + 0.5;
const SUNK = 0.3;

/** a sprite of a full picture, its corner and size in the land's art px */
function sprite(key: string, x: number, y: number, w: number, h: number, depth: number, data: Record<string, unknown> = {}) {
  const frame = { name: `${key}:${x},${y}`, cutWidth: w, cutHeight: h };
  return {
    scene: {}, texture: { key }, frame, visible: true, alpha: 1, isCropped: false, flipX: false, rotation: 0, originX: 0, originY: 0, scaleX: 1 / ART, scaleY: 1 / ART,
    x: CORNER + x / ART, y: CORNER + y / ART, depth, data: { get: (k: string) => data[k] },
  };
}

const shape = shapes().list.findIndex((s) => s.dx.length === 11 && s.dx[10] === 0);
const thread = (x: number, y: number): Thread => ({ x, y, h: 11, shape, mean: [90, 120, 40], span: [10, 10, 10] }) as unknown as Thread;

/** the meadow round a piece at 1200..1280, 480..600 whose stone ends at row 520: two threads rooted before the stone, over the piece's box, and one off it */
function meadow() {
  const threads = [thread(1216, 524), thread(1230, 526), thread(1190, 526)].sort((a, b) => a.y - b.y || a.x - b.x);
  const i = Math.floor(1216 / CHUNK.w);
  const j = Math.floor(526 / CHUNK.h);
  const chunk = { key: `${i},${j}`, i, j, threads, tints: threads.map(() => [0, 0]), lit: 0, near: '', hits: new Map(), wins: [] as [number, number, number][], before: new Map(), front: [], low: '', under: new Map(), gone: new Set<number>() };
  const list: unknown[] = [];
  const grass = Object.assign(Object.create(PaintedThreads.prototype) as object, {
    slots: [chunk], edges: new Map(), covers: new Map(), looks: new WeakMap(), standing: new Map(), statics: [], lies: [], staticSig: '', art: ART, x: CORNER, y: CORNER, fill: () => undefined,
    world: { children: { list }, cameras: { main: { worldView: { x: 300, y: 100, right: 380, bottom: 180 } } } },
    host: { people: () => [], mask: (f: { cutWidth: number; cutHeight: number }) => ({ w: f.cutWidth, h: f.cutHeight, d: new Uint8Array(f.cutWidth * f.cutHeight).fill(1) }) },
  }) as unknown as { lookRound(f: unknown): Generator<void, void> };
  return { chunk, look: (...things: unknown[]) => { list.splice(0, list.length, ...things); for (const _ of grass.lookRound({ logs: [] })); } };
}

describe('the grass before a piece that is seen through', () => {
  const own = (depth: number) => sprite(PIECE, 1200, 480, 80, 120, depth, { footDepth: CORNER + 601 / ART });
  const row = sprite(PIECE, 1200, 480, 80, 40, CORNER + 521 / ART - 0.03, { rectOf: {} });

  it('stays as it stood when the window opens and its sprite sinks under the ground', () => {
    const m = meadow();
    m.look(own(LOW), row);
    const shut = m.chunk.wins.map(([k]) => k);
    expect(shut).toHaveLength(2);
    expect(m.chunk.gone.size).toBe(0);
    m.look(own(SUNK), row);
    expect([...m.chunk.gone]).toEqual([]);
    expect(m.chunk.wins.map(([k]) => k)).toEqual(shut);
  });

  it('is still taken off a thing that lies on the ground', () => {
    const m = meadow();
    m.look(sprite(PIECE, 1200, 480, 80, 120, 2));
    expect(m.chunk.gone.size).toBe(2);
  });
});
