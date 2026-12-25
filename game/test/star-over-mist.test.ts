/** The leading star and a tool's star are the signs that lead into the mist, so the painted mist is drawn under them. */
import { describe, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { paintedFogDepth } from '../src/light';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});

describe('the star on a painted land', () => {
  test('both of its pictures are drawn over the painted mist', () => {
    const depths: number[] = [];
    const image = () => {
      const self = { setOrigin: () => self, setScale: () => self, setDepth: (d: number) => (depths.push(d), self) };
      return self;
    };
    const was = app.painted;
    app.painted = {} as NonNullable<typeof app.painted>;
    const world = Object.assign(Object.create(WorldScene.prototype) as { makeStar(): object }, { add: { image }, textures: { exists: () => true } });
    world.makeStar();
    app.painted = was;
    expect(depths).toHaveLength(2);
    for (const d of depths) expect(d).toBeGreaterThan(paintedFogDepth());
  });
});
