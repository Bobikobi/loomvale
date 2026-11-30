/**
 * The painted page draws no air, so the emitters it hides (and the ones under the hidden veil) are not stepped (public #999, the air cut):
 * `idleEmitter` takes one off the update list, clears it and turns its bursts into no-ops; the pixel ground never calls it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { idleEmitter } from '../src/idle-air';

const SRC = join(__dirname, '..', 'src');

function fakeEmitter() {
  const e = { alive: [1, 2, 3] as number[], emitting: true, steps: 0, bursts: 0 } as {
    alive: number[];
    emitting: boolean;
    steps: number;
    bursts: number;
    stop(): void;
    killAll(): void;
    emitParticle(): unknown;
    explode(n: number): void;
  };
  e.stop = () => void (e.emitting = false);
  e.killAll = () => void (e.alive.length = 0);
  e.emitParticle = () => {
    e.alive.push(1);
    return {};
  };
  e.explode = (n) => {
    for (let i = 0; i < n; i++) e.emitParticle();
  };
  return e;
}

function fakeScene() {
  const list = new Set<unknown>();
  return { list, sys: { updateList: { remove: (o: unknown) => list.delete(o) } } };
}

describe('idleEmitter', () => {
  test('takes an emitter off the update list, stops it and clears it; a burst then adds nothing', () => {
    const scene = fakeScene();
    const e = fakeEmitter();
    scene.list.add(e);
    expect(idleEmitter(scene, e)).toBe(true);
    expect(idleEmitter(scene, e)).toBe(false);
    expect(scene.list.has(e)).toBe(false);
    expect(e.emitting).toBe(false);
    expect(e.alive.length).toBe(0);
    e.explode(8);
    expect(e.alive.length).toBe(0);
  });

  test('does it once, and leaves anything that is not an emitter alone', () => {
    const scene = fakeScene();
    const e = fakeEmitter();
    idleEmitter(scene, e);
    e.emitParticle = () => {
      e.alive.push(9);
      return {};
    };
    idleEmitter(scene, e);
    e.explode(1);
    expect(e.alive.length).toBe(1);
    for (const other of [undefined, null, {}, { killAll: () => 0 }]) expect(() => idleEmitter(scene, other)).not.toThrow();
  });
});

describe('the pixel ground keeps its air', () => {
  test('only painted.ts hideAir idles an emitter; the scene and the effect layer never do', () => {
    const read = (f: string) => readFileSync(join(SRC, f), 'utf8');
    expect(read('scenes/world.ts')).not.toMatch(/idleEmitter/);
    expect(read('effect-layer.ts')).not.toMatch(/idleEmitter/);
    const painted = read('painted.ts');
    const uses = painted.match(/idleEmitter\(/g) ?? [];
    // its calls: the scene's `addedtoscene` listener and the two in hideAir, which only the painted mount runs (main.ts returns before it when the ground is off)
    expect(uses.length).toBe(3);
    expect(painted).toMatch(/addedtoscene[^]*?idleEmitter\(w, obj\)/);
    expect(painted).toMatch(/private hideAir\(\): void \{[^]*?idleEmitter\(this\.world, obj\);[^]*?idleEmitter\(this\.world, child\)/);
  });
});
