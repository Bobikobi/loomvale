import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { ADD: 'ADD' }, TintModes: { FILL: 'FILL' } }));

import { MOMENTS } from '../src/effects';
import { SUCCESS_LIGHT_MS } from '../src/jolt';
import { PAINTED_LIGHTS, lightDepth, momentLevel } from '../src/light';
import { MomentLight, momentPicture, momentShare } from '../src/moment-light';
import { EffectLayer } from '../src/effect-layer';

describe("a moment's light at night", () => {
  it('burns in six steps at most, four strengths, and is gone after its time', () => {
    const steps: (number | undefined)[] = [];
    for (let t = 0; t <= SUCCESS_LIGHT_MS; t++) if (!steps.length || steps[steps.length - 1] !== momentShare(t)) steps.push(momentShare(t));
    expect(steps).toEqual([0.5, 1, 0.75, 0.5, 0.25, undefined]);
  });

  it('begins a frame after the sparks, stays where it was born, and a smaller one leaves a larger one', () => {
    const m = new MomentLight();
    m.start(100.1, 50.3, 2.5);
    expect(m.at(1000)).toBeUndefined();
    const first = m.at(1016)!;
    expect(first).toMatchObject({ x: 100, y: 50.25, share: 0.5, reach: 1, kind: 'moment', brief: true });
    m.start(140, 90, 1.5);
    expect(m.at(1300)).toMatchObject({ x: 100, y: 50.25, share: 1 });
    expect(m.at(1000 + SUCCESS_LIGHT_MS)).toBeUndefined();
    m.start(140, 90, 1.5);
    m.at(3000);
    expect(m.at(3016)!.reach).toBeCloseTo(0.6);
  });

  it('reaches no farther than the lantern, a level the farthest', () => {
    const scale = (id: 'level' | 'quest-done' | 'safe') => (MOMENTS[id].parts.find((p) => p.fx === 'light') as { scale: number }).scale;
    expect(scale('level')).toBeGreaterThan(scale('quest-done'));
    expect(scale('quest-done')).toBeGreaterThan(scale('safe'));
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

  it('lays by day the very picture it laid before the night had its own light', () => {
    const laid = (hook?: EffectLayer['momentLight']) => {
      const calls: unknown[] = [];
      const img: Record<string, unknown> = {};
      for (const f of ['setBlendMode', 'setDepth', 'setAlpha', 'setScale']) img[f] = (v: unknown) => (calls.push([f, v]), img);
      const scene = { textures: { exists: () => true }, add: { image: (...a: unknown[]) => (calls.push(a), img) }, tweens: { chain: (c: { tweens: unknown[] }) => calls.push(c.tweens) } };
      const layer = new EffectLayer(scene as never, 9800, 16);
      layer.softLight = (foot) => ({ key: 'fx-air-made', scale: 0.1, depth: foot + 1 });
      layer.momentLight = hook;
      for (const id of ['level', 'quest-done', 'safe'] as const) layer.moment(id, { x: 50, y: 100 }, 0, false);
      return calls;
    };
    const before = laid();
    expect(before).toHaveLength(18);
    expect(laid(() => momentPicture(0))).toEqual(before);
  });

  it('has no jump at dusk: a minute changes the picture by at most a twentieth, the pool by a fiftieth', () => {
    const night = (minute: number) => Math.min(1, Math.max(0, minute / 120));
    for (let m = -5; m < 125; m++) {
      expect(Math.abs(momentPicture(night(m + 1)) - momentPicture(night(m)))).toBeLessThan(0.05);
      expect(Math.abs(night(m + 1) - night(m))).toBeLessThan(0.02);
    }
  });

  it('lays no picture over the body when the land says none is left', () => {
    const scene = { textures: { exists: () => true }, add: { image: () => { throw new Error('a picture was laid'); } } };
    const layer = new EffectLayer(scene as never, 9800, 16);
    const asked: number[][] = [];
    layer.momentLight = (...a) => (asked.push(a), 0);
    expect(layer.moment('safe', { x: 5, y: 9 }, 0, false)).toEqual(['light']);
    expect(asked).toEqual([[5, 9, 1.5]]);
  });
});
