/**
 * The figure behind a painted land's wall (public #1047): her cast shadow lies under the walls' strips and reaches past her own frame, so the wall in front of her is asked about the
 * shadow's box too. Without that the morning and evening shadow was drawn on the wall's face from behind it. The same holds for every moving caster, an animal as much as her.
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { OccIndex, type OccRect } from '../src/painted-occlude';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const unit = { x: 0, y: 0, w: 512, h: 512 };

/** Runs the strips' step for one figure at world (50, 25), 16 x 20 world px, and the box her shadow covers; returns the rectangles shown. */
type Box = { x: number; y: number; displayWidth: number; displayHeight: number };

function strips(rects: OccRect[], shade?: Box, others: { depth: number; shade: Box }[] = []): number[] {
  const player = { texture: { key: 'chars/walker' }, frame: { cutWidth: 16, cutHeight: 20 }, x: 50, y: 25, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, displayWidth: 16, displayHeight: 20, depth: 25, flipX: false, visible: true };
  const image = { setCrop: () => image, setDepth: () => image, setVisible: () => image };
  const mount = {
    occ: new OccIndex({ format: 1, scene: 't', rects }, [unit]),
    world: {
      children: { list: [player] },
      player,
      cast: {
        eachOwnShadow: (fn: (caster: { depth: number }, shadow: Box) => void) => {
          if (shade) fn(player, shade);
          for (const o of others) fn({ depth: o.depth }, o.shade);
        },
      },
    },
    origin: [0, 0],
    stripWant: new Set<number>(),
    stripAsk: new Set<number>(),
    stripImgs: new Map<number, unknown>(),
    actorKeys: new Map<string, boolean>(),
    actorAsks: new WeakMap<object, unknown>(),
    unitImgs: { has: () => true },
    opaqueBox: () => undefined,
    poolOf: () => [],
    newStrip: () => image,
    ...Object.fromEntries(['queryOwnStrip', 'releaseStrip'].map((k) => [k, (PaintedMount.prototype as unknown as Record<string, unknown>)[k]])),
  };
  (PaintedMount.prototype as unknown as { stepStrips(this: unknown): void }).stepStrips.call(mount);
  return [...mount.stripImgs.keys()];
}

// a wall in front of her (foot on land art row 129, hers is 100), left of her frame (art x 168 to 232)
const front: OccRect = [0, 100, 40, 30, 129];
// a wall behind her, in the same place across
const behind: OccRect = [0, 40, 40, 30, 69];
const shadow = { x: 0, y: 10, displayWidth: 48, displayHeight: 16 };

describe('the walls over her cast shadow', () => {
  it('draws the wall in front of her over a shadow that reaches past her frame', () => {
    expect(strips([front], shadow)).toEqual([0]);
  });

  it('leaves a wall behind her under her shadow', () => {
    expect(strips([behind, front], shadow)).toEqual([1]);
  });

  it('draws no strip there when no shadow shows', () => {
    expect(strips([front])).toEqual([]);
  });
});

describe('the walls over an animal\'s cast shadow', () => {
  it('draws the wall in front of the animal over its shadow, while hers is elsewhere', () => {
    expect(strips([front], undefined, [{ depth: 25, shade: shadow }])).toEqual([0]);
  });

  it('asks at the animal\'s own depth, not hers: a wall behind the animal stays under its shadow', () => {
    // the animal stands in front of both walls (its foot row is below theirs), she behind the second
    expect(strips([behind, front], undefined, [{ depth: 40, shade: shadow }])).toEqual([]);
  });
});
