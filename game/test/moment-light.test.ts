import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { ADD: 'ADD' }, TintModes: { FILL: 'FILL' } }));

import { MOMENTS, type MomentId } from '../src/effects';
import { SUCCESS_LIGHT_MS } from '../src/jolt';
import { PAINTED_LIGHTS, lightDepth, momentLevel } from '../src/light';
import { MomentLight, momentPicture, momentShare } from '../src/moment-light';
import { EffectLayer } from '../src/effect-layer';

const LEVEL = MOMENTS.level.parts.find((p) => p.fx === 'light') as { scale: number; up: number };

/** A layer as a painted land sets it, and the pictures it lays. */
function painted(weight: number) {
  const images: { x: number; y: number; key: string; depth?: number; scale?: number; alphas?: number[] }[] = [];
  const scene = {
    textures: { exists: () => true },
    add: {
      image: (x: number, y: number, key: string) => {
        const o: (typeof images)[number] = { x, y, key };
        images.push(o);
        const img = { setBlendMode: () => img, setAlpha: () => img, setDepth: (d: number) => ((o.depth = d), img), setScale: (k: number) => ((o.scale = k), img), o };
        return img;
      },
    },
    tweens: { chain: (c: { targets: { o: (typeof images)[number] }; tweens: { alpha: number }[] }) => (c.targets.o.alphas = c.tweens.map((t) => t.alpha)) },
  };
  const layer = new EffectLayer(scene as never, 9800, 16);
  layer.levelLight = (_x, foot) => ({ key: 'fx-air-made', scale: 0.1, depth: foot + 1, weight });
  return { layer, images };
}

describe("a new level's light on a painted land", () => {
  it('burns in six steps at most, four strengths, and is gone after its time', () => {
    const steps: (number | undefined)[] = [];
    for (let t = 0; t <= SUCCESS_LIGHT_MS; t++) if (!steps.length || steps[steps.length - 1] !== momentShare(t)) steps.push(momentShare(t));
    expect(steps).toEqual([0.5, 1, 0.75, 0.5, 0.25, undefined]);
  });

  it('begins a frame after the sparks and stays where it was born', () => {
    const m = new MomentLight();
    m.start(100.1, 50.3);
    expect(m.at(1000)).toBeUndefined();
    expect(m.at(1016)).toEqual({ x: 100, y: 50.25, share: 0.5, kind: 'moment', brief: true });
    expect(m.at(1300)).toMatchObject({ x: 100, y: 50.25, share: 1 });
    expect(m.at(1000 + SUCCESS_LIGHT_MS)).toBeUndefined();
    expect(m.at(1016)).toBeUndefined();
  });

  it('is out when another session is loaded', () => {
    const m = new MomentLight();
    m.start(100, 50);
    m.at(1000);
    m.clear();
    expect(m.at(1016)).toBeUndefined();
  });

  it('reaches no farther than the lantern', () => {
    expect(PAINTED_LIGHTS.moment.reach).toBeLessThanOrEqual(PAINTED_LIGHTS.lantern.reach);
  });

  it('falls from its middle on: no flat part over 8 art px, and at least 40 art px to nothing', () => {
    for (const R of [100, 80, 60]) {
      expect([momentLevel(0, R), momentLevel(R, R), momentLevel(R + 5, R)]).toEqual([1, 0, 0]);
      for (let d = 0; d + 8 <= R; d++) expect(momentLevel(d, R) - momentLevel(d + 8, R)).toBeGreaterThan(0.01);
      expect(momentLevel(R - 40, R)).toBeGreaterThan(0.2);
    }
  });

  it('crosses with the added picture: by day no pool, at night no picture', () => {
    const depth = (night: number) => lightDepth({ kind: 'moment', share: 1 }, night);
    expect([momentPicture(0), depth(0)]).toEqual([1, 0]);
    expect([momentPicture(1), depth(1)]).toEqual([0, 1]);
    for (let n = 0; n <= 1; n += 0.05) expect(momentPicture(n) + depth(n)).toBeLessThanOrEqual(1.0001);
  });

  it('by day the sparks and motes lie over it in their look for it; at night, and at every other moment, they are as they were', () => {
    const thrown = (weight: number, id: MomentId = 'level') => {
      const { layer } = painted(weight);
      const out: [string, string, number][] = [];
      layer.thrower = (texture, style, _x, _y, ground) => (out.push([texture, style, ground]), true);
      layer.moment(id, { x: 50, y: 100 }, 0, true);
      return out;
    };
    // the light lies at 101 in this layer
    expect(thrown(momentPicture(0))).toEqual([['fx-spark', 'rise-lit', 101.5], ['fx-mote', 'rise-lit', 101.5]]);
    for (const night of [0.15, 0.5, 1]) expect(thrown(momentPicture(night)), `night ${night}`).toEqual([['fx-spark', 'rise', 100.5], ['fx-mote', 'rise', 100.5]]);
    expect(thrown(1, 'quest-done')).toEqual([['fx-spark', 'rise', 100.5]]);
  });

  it('is laid at a new level and at no other moment on a painted land', () => {
    const SOFT = 'fx-air-made';
    const lit = (Object.keys(MOMENTS) as MomentId[]).filter((id) => {
      const { layer, images } = painted(1);
      layer.moment(id, { x: 50, y: 100 }, 0, false);
      return images.some((i) => i.key === SOFT);
    });
    expect(lit).toEqual(['level']);
    const at = (weight: number) => {
      const { layer, images } = painted(weight);
      expect(layer.moment('level', { x: 50, y: 100 }, 0, false)).toEqual(['light']);
      return images;
    };
    // by day the whole picture over the body, at night none: the pool has it
    expect(at(1)).toEqual([{ x: 50, y: 100 - LEVEL.up, key: SOFT, depth: 101, scale: LEVEL.scale * 0.1, alphas: [0.85, 0.85, 0] }]);
    expect(at(0)).toEqual([]);
  });

  it('has no jump at dusk: a minute changes the picture by at most a twentieth, the pool by a fiftieth', () => {
    const night = (minute: number) => Math.min(1, Math.max(0, minute / 120));
    for (let m = -5; m < 125; m++) {
      expect(Math.abs(momentPicture(night(m + 1)) - momentPicture(night(m)))).toBeLessThan(0.05);
      expect(Math.abs(night(m + 1) - night(m))).toBeLessThan(0.02);
    }
  });
});
