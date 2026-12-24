/**
 * The painted page draws none of the 16 px air, so the emitters it hides (and the ones under the hidden veil) are not stepped (public #999, the
 * air cut): `idleEmitter` takes one off the update list, clears it and turns its bursts into no-ops; the pixel ground never calls it. What the
 * valley's air shows is drawn smooth (track #1307): `cutFromPainted` lets those textures through, and is held here key by key.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { DUST, EMBER, FLY, GLINT, MOTE, SMOKE } from '../src/air-core';
import { cutFromPainted, idleEmitter } from '../src/idle-air';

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

describe('what the painted page cuts, key by key', () => {
  const cut: Record<string, boolean> = {
    // the classic door's 16 px air: cut
    'fx-mote': true,
    'fx-fly': true,
    'fx-spark': true,
    'fx-smoke': true,
    'fx-butterfly': true,
    'fx-leaf-fall': true,
    'fx-rain': true,
    'fx-land-drop': true,
    'fx-land-dimple': true,
    'fx-land-ring': true,
    'fx-land-ripple': true,
    'senses-glow': true,
    'senses-glint': true,
    'senses-glint-fine': true,
    // the smooth air: shown
    [MOTE.key]: false,
    [DUST.key]: false,
    [FLY.key]: false,
    [SMOKE.key]: false,
    [EMBER.key]: false,
    [GLINT.key]: false,
    // not an effect at all
    'core/props/campfire': false,
    '': false,
  };
  test.each(Object.entries(cut))('%s cut: %s', (key, is) => {
    expect(cutFromPainted(key)).toBe(is);
  });

  test('both places that cut ask the one predicate', () => {
    const painted = readFileSync(join(SRC, 'painted.ts'), 'utf8');
    expect(painted.match(/cutFromPainted\(key\)/g)).toHaveLength(2);
  });
});

describe('the pixel ground keeps its air', () => {
  test('only painted.ts idles an emitter; the scene and the effect layer never do', () => {
    const read = (f: string) => readFileSync(join(SRC, f), 'utf8');
    expect(read('scenes/world.ts')).not.toMatch(/idleEmitter/);
    expect(read('effect-layer.ts')).not.toMatch(/idleEmitter/);
    const painted = read('painted.ts');
    expect(painted).toMatch(/addedtoscene[^]*?idleEmitter\(w, obj\)/);
    expect(painted).toMatch(/private hideAir\(\): void \{[^]*?idleEmitter\(this\.world, obj\);[^]*?this\.idleUnder\(obj as/);
  });
});

describe('the wound edge on a painted land', () => {
  // `fx-hurt-edge` is one screen-sized gradient made at the screen's own resolution, not 16 px air; its key starts with `fx-`, so the painted page's
  // cut (`hideAir`) hid it every frame and a wound never showed its red there. It stays in the cut's own exception, as the landing dust does.
  test('the key is cut by the predicate, so the image must be kept', () => {
    expect(cutFromPainted('fx-hurt-edge')).toBe(true);
  });

  test('edgeTint keeps the edge image out of the painted cut', () => {
    const world = readFileSync(join(SRC, 'scenes/world.ts'), 'utf8');
    const edge = world.slice(world.indexOf('private edgeTint('));
    const body = edge.slice(0, edge.indexOf('// ----'));
    expect(body).toMatch(/this\.hurtEdge \?\?= [^;]*;[^]*?keptInPainted\.add\(this\.hurtEdge\)/);
  });
});
